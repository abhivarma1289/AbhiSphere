import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@google/genai";
import { decideAction, type ChatAction } from "../../chat/api";
import type { VoicePhase } from "../../chat/components/VoiceScreen";
import { getVoicePrefs, setVoicePrefs, type Tone } from "../voice-prefs";
import { liveTool, saveLiveTranscript, startLive, type CallKind, type LiveVoiceName } from "./api";
import { Player, startMic, type Mic } from "./audio";
import { setVoiceBusy } from "../voice-busy";
import { isStaleChunkError, reloadForNewVersion } from "../../../lib/staleVersion";

/** your tone setting → a Gemini voice */
const VOICE_FOR: Record<Tone, LiveVoiceName> = { deeper: "Charon", natural: "Zephyr", brighter: "Kore" };

type Turn = { role: "user" | "assistant"; text: string };

/**
 * 🎙️ Live voice (Wave 6) — talk naturally, interrupt any time, the AI answers in a real voice.
 * The mic streams to Gemini Live with a short-lived pass from our server; tools run on OUR server.
 */
export function useLiveVoice() {
  const [active, setActive] = useState(false);
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [heard, setHeard] = useState("");
  const [caption, setCaption] = useState("");
  const [note, setNote] = useState("");
  const [muted, setMuted] = useState(false);
  const [talking, setTalking] = useState(false);
  const [actions, setActions] = useState<ChatAction[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [volume, setVolumeState] = useState(() => getVoicePrefs().liveVolume);
  const [headphones, setHeadphonesState] = useState(() => getVoicePrefs().headphones);

  const session = useRef<Session | null>(null);
  const mic = useRef<Mic | null>(null);
  const player = useRef<Player | null>(null);
  const convo = useRef<string | null>(null);
  const turns = useRef<Turn[]>([]);
  const userText = useRef("");
  const aiText = useRef("");
  const toolsBusy = useRef(0);
  const mutedRef = useRef(false);
  const open = useRef(false);
  const ticker = useRef<number | null>(null);

  const flush = () => {
    if (userText.current.trim()) turns.current.push({ role: "user", text: userText.current.trim() });
    if (aiText.current.trim()) turns.current.push({ role: "assistant", text: aiText.current.trim() });
    userText.current = "";
    aiText.current = "";
  };

  /** stop everything; save what was said. `why` = shown on screen (call dropped etc.) */
  const cleanup = useCallback(async (why?: string): Promise<boolean> => {
    open.current = false;
    setVoiceBusy("live", false);
    if (ticker.current) window.clearInterval(ticker.current);
    ticker.current = null;
    mic.current?.stop();
    mic.current = null;
    player.current?.close();
    player.current = null;
    const s = session.current;
    session.current = null;
    try {
      s?.close();
    } catch {
      /* already closed */
    }
    flush();
    const id = convo.current;
    const said = turns.current;
    turns.current = [];
    setPhase("idle");
    setTalking(false);
    if (why) setNote(why);
    if (!id) return false;
    convo.current = null;
    // the chat keeps the conversation (an empty talk leaves no chat behind)
    const r = await saveLiveTranscript(id, said).catch(() => null);
    return !!r && !r.deleted;
  }, []);

  const notesRef = useRef(true);
  const openMic = (echoCancel: boolean) =>
    startMic((b64, level) => {
      setTalking(level > 0.08);
      if (!mutedRef.current && session.current) session.current.sendRealtimeInput({ audio: { data: b64, mimeType: "audio/pcm;rate=16000" } });
    }, echoCancel);
  const callRef = useRef<{ kind: CallKind; id: string } | null>(null);
  const start = useCallback(async (useNotes?: boolean, firstWords?: string, call?: { kind: CallKind; id: string }) => {
    callRef.current = call ?? null;
    if (useNotes !== undefined) notesRef.current = useNotes;
    if (open.current) return;
    setActive(true);
    setNote("");
    setHeard("");
    setCaption("");
    setActions([]);
    setMuted(false);
    mutedRef.current = false;
    setPhase("thinking");
    open.current = true;
    setVoiceBusy("live", true); // the wake word lets go of the mic
    try {
      const prefs = getVoicePrefs();
      const p = new Player(prefs.liveVolume);
      player.current = p;
      await p.resume(); // must happen inside the tap
      const pass = await startLive({ voice: VOICE_FOR[prefs.tone] ?? "Zephyr", useNotes: notesRef.current, assistantName: prefs.assistantName || "Aura", callKind: call?.kind, callId: call?.id });
      convo.current = pass.conversationId;
      setConversationId(pass.conversationId);

      let sdk: typeof import("@google/genai");
      try {
        sdk = await import("@google/genai"); // loaded only when you use live voice
      } catch (e) {
        if (isStaleChunkError(e) && reloadForNewVersion()) throw new Error("Updating the app…");
        throw e;
      }
      const { GoogleGenAI, Modality } = sdk;
      const ai = new GoogleGenAI({ apiKey: pass.token, httpOptions: { apiVersion: "v1beta" } });
      const s = await ai.live.connect({
        model: pass.model,
        config: { responseModalities: [Modality.AUDIO] }, // the real settings are locked into the pass
        callbacks: {
          onmessage: (m) => {
            const sc = m.serverContent;
            if (sc?.interrupted) {
              player.current?.stop(); // you talked over it → it stops at once
              if (aiText.current.trim()) turns.current.push({ role: "assistant", text: `${aiText.current.trim()}…` });
              aiText.current = "";
            }
            if (sc?.inputTranscription?.text) {
              userText.current += sc.inputTranscription.text;
              setHeard(userText.current.trim());
            }
            for (const part of sc?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                if (userText.current.trim()) {
                  turns.current.push({ role: "user", text: userText.current.trim() });
                  userText.current = "";
                }
                player.current?.play(part.inlineData.data);
              }
            }
            if (sc?.outputTranscription?.text) {
              aiText.current += sc.outputTranscription.text;
              setCaption(aiText.current.trim().slice(-220));
            }
            if (sc?.turnComplete) {
              flush();
              setHeard("");
            }
            if (m.goAway) setNote("This voice session ends in a moment — tap the mic to start a new one.");
            for (const fc of m.toolCall?.functionCalls ?? []) {
              toolsBusy.current++;
              const id = convo.current;
              void (async () => {
                let response: Record<string, unknown>;
                try {
                  const args = { ...(fc.args ?? {}) } as Record<string, unknown>;
                  // 😴 snooze: the AI says how long; WHICH reminder = the call we answered (server checks it's mine)
                  if (fc.name === "snooze_reminder" && callRef.current) Object.assign(args, callRef.current);
                  const r = await liveTool(id!, fc.name ?? "", args);
                  if (r.action) setActions((cur) => [...cur, r.action!]);
                  if (r.decided)
                    setActions((cur) => cur.map((a) => (a.id === r.decided!.id ? { ...a, status: r.decided!.status, resultNoteId: r.decided!.noteId } : a)));
                  response = { result: r.result };
                } catch (e) {
                  response = { error: e instanceof Error ? e.message : "Tool failed" };
                } finally {
                  toolsBusy.current--;
                }
                session.current?.sendToolResponse({ functionResponses: [{ id: fc.id, name: fc.name, response }] });
              })();
            }
          },
          onerror: () => setNote("Connection problem — tap the mic to try again."),
          onclose: (e) => {
            if (!open.current) return;
            const why = e.reason ?? "";
            // 🧮 Google's free tier allows only a few live voice sessions at a time / per day
            const quota = /quota|exhaust|rate limit|429|too many/i.test(why);
            void cleanup(
              quota
                ? "Google's free voice limit is used up for now — try again in a few minutes. (A paid Gemini plan removes this.)"
                : why
                  ? `Voice session ended (${why.slice(0, 80)})`
                  : "Voice session ended — tap the mic to talk again.",
            );
          },
        },
      });
      session.current = s;
      // 👂 woken by "Hey Aura, …" → that question goes first; just "Hey Aura" → a short hello
      const said = firstWords?.trim();
      if (said) turns.current.push({ role: "user", text: said });
      s.sendClientContent({
        turns: [
          {
            role: "user",
            parts: [
              {
                text:
                  said ||
                  (call
                    ? `[The user just answered your reminder call. Greet them by first name and tell them this reminder in one or two short sentences, exactly as it is — don't invent anything: ${pass.call?.text ?? pass.call?.title ?? "their reminder"}. Then ask: done, snooze, or anything else?]`
                    : "[The user just said your name to start talking, like saying 'Hey Siri'. Reply ONLY with a short, warm greeting using their first name, for example 'Hey Abhi, how can I help?' — then wait for them to speak.]"),
              },
            ],
          },
        ],
        turnComplete: true,
      });

      mic.current = await openMic(!prefs.headphones);

      // the sphere follows what's happening
      ticker.current = window.setInterval(() => {
        setPhase(mutedRef.current ? "idle" : player.current?.playing ? "speaking" : toolsBusy.current ? "thinking" : "listening");
      }, 120);
    } catch (e) {
      await cleanup();
      setActive(false);
      throw e instanceof Error ? e : new Error("Couldn't start live voice");
    }
  }, [cleanup]);

  /** end the talk → the chat it was saved in (null when nothing was said) */
  const stop = useCallback(async (): Promise<string | null> => {
    const id = convo.current;
    const kept = await cleanup();
    setActive(false);
    setNote("");
    return kept ? id : null;
  }, [cleanup]);

  /** 🎤 mute ↔ listen; when the session dropped, this starts a new one */
  const toggleMic = useCallback(() => {
    if (!open.current) {
      void start().catch((e: Error) => setNote(e.message));
      return;
    }
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
    if (mutedRef.current) player.current?.stop();
  }, [start]);

  /** 🎧 headphones on/off — the mic restarts with / without echo cancelling right away */
  const setHeadphones = useCallback(async (on: boolean) => {
    setHeadphonesState(on);
    setVoicePrefs({ headphones: on });
    if (!mic.current) return;
    mic.current.stop();
    mic.current = null;
    try {
      mic.current = await openMic(!on);
    } catch {
      setNote("Couldn't restart the mic — end and start again.");
    }
  }, []);

  /** 🔊 louder / quieter — works on top of the phone's own volume, remembered */
  const setVolume = useCallback((v: number) => {
    setVolumeState(v);
    player.current?.setVolume(v);
    setVoicePrefs({ liveVolume: v });
  }, []);

  /** tapping Save / Cancel on a card (same server check as in the chat) */
  const decide = useCallback(async (action: ChatAction, decision: "save" | "cancel") => {
    const id = convo.current;
    if (!id) return;
    setActions((cur) => cur.map((a) => (a.id === action.id ? { ...a, status: decision === "save" ? "saving" : "cancelled" } : a)));
    try {
      const r = await decideAction(id, action.id, decision);
      setActions((cur) => cur.map((a) => (a.id === action.id ? { ...a, status: r.status, resultNoteId: r.noteId } : a)));
      // tell the AI, so it doesn't ask again
      session.current?.sendClientContent({
        turns: [{ role: "user", parts: [{ text: `[I tapped ${decision === "save" ? "Save" : "Cancel"} on the card "${action.title}" — status: ${r.status}.]` }] }],
        turnComplete: true,
      });
    } catch (e) {
      setActions((cur) => cur.map((a) => (a.id === action.id ? { ...a, status: "pending" } : a)));
      setNote(e instanceof Error ? e.message : "Couldn't save");
    }
  }, []);

  useEffect(
    () => () => {
      void cleanup();
    },
    [cleanup],
  );

  return { headphones, setHeadphones, volume, setVolume, active, phase, heard, caption, note, muted, talking, actions, conversationId, start, stop, toggleMic, decide, supported: liveSupported() };
}

export function liveSupported() {
  return typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== "undefined" && typeof WebSocket !== "undefined";
}
