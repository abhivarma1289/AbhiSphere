import { useSmoothNavigate } from "../../../lib/useSmoothNavigate";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  InputBase,
  ButtonBase,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  SwipeableDrawer,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
  Slider,
} from "@mui/material";
import AddCommentOutlinedIcon from "@mui/icons-material/AddCommentOutlined";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import StopIcon from "@mui/icons-material/Stop";
import ReactMarkdown from "react-markdown";
import { useSearchParams } from "react-router-dom";
import { getAuth } from "firebase/auth";
import { setAmbientBusy } from "../../../theme/ambient";
import MenuBookOutlinedIcon from "@mui/icons-material/MenuBookOutlined";
import TravelExploreIcon from "@mui/icons-material/TravelExplore";
import {
  deleteAllConversations,
  deleteConversation,
  getConversation,
  listConversations,
  streamChatMessage,
  decideAction,
  titleConversation,
  type ChatAction,
  transcribeSpeech,
  type ChatMessage,
  type ConversationSummary,
} from "../api";
import ConversationList from "../components/ConversationList";
import { useVoiceTurn } from "../../voice/useVoiceTurn";
import ActionCard from "../components/ActionCard";
import { useSpeechRecognition } from "../../voice/useSpeechRecognition";
import { useSpeechLang } from "../../voice/speech-langs";
import { usePageHeader } from "../../../layouts/header";
import { useBackButton } from "../../../lib/useBackButton";
import SpeakButton from "../../voice/SpeakButton";
import { speakStream, stopSpeaking } from "../../voice/speaker";
import { playChime } from "../../voice/sounds";
import VoiceScreen, { type VoicePhase } from "../components/VoiceScreen";
import GraphicEqIcon from "@mui/icons-material/GraphicEq";
import HistoryIcon from "@mui/icons-material/History";
import MicNoneOutlinedIcon from "@mui/icons-material/MicNoneOutlined";
import DictationBar from "../../../components/DictationBar";
import { useDictation } from "../../voice/useDictation";
import { APP_NAME } from "../../../config/brand";
import { firstNameOf } from "../../../lib/userName";
import { useLiveVoice } from "../../voice/live/useLiveVoice";
import VolumeDownIcon from "@mui/icons-material/VolumeDown";
import VolumeUpIcon from "@mui/icons-material/VolumeUp";
import HeadphonesIcon from "@mui/icons-material/Headphones";
import { useVoicePrefs } from "../../voice/voice-prefs";
import { setVoiceBusy } from "../../voice/voice-busy";
import { launchLiveVoice } from "../../voice/live/voice-launcher";

/** Messages, header and composer share one centred column → their edges line up. */
const COLUMN = 800;

/** ChatGPT-style filled round button (send / stop / voice) */
const roundButton = {
  width: 40,
  height: 40,
  bgcolor: "text.primary",
  color: "background.paper",
  "&:hover": { bgcolor: "text.secondary" },
  "&.Mui-disabled": { bgcolor: "action.disabledBackground", color: "action.disabled" },
} as const;

const SUGGESTIONS = [
  "Plan my day in 5 bullet points",
  "Explain embeddings like I'm 10",
  "Give me a quick healthy dinner idea",
];

/** Notes mode answered "I couldn't find that in your notes." → offer to ask the normal AI instead */
const notFoundInNotes = (text: string) => /couldn['’]t find (that|this|it|anything)[^.]*in your notes/i.test(text);
/** Voice: "yes" / "yeah" / "sure" / "haan" … → accept the offer */
const saidYes = (text: string) =>
  /^(yes|yeah|yep|yup|ok|okay|sure|please|go ahead|do it|search|haan|ha|han|ji|haa)\b/i.test(text.trim());

/** Voice: "no" / "cancel" → turn the proposal down */
const saidNo = (text: string) =>
  /^(no|nope|nah|cancel|don'?t|do not|leave it|not now|vaddu|nahi|nahin|mat)\b/i.test(text.trim());

/** "…saving [1] and [3]." → {1, 3} — which sources the answer really used. */
function citedNumbers(text: string): Set<number> {
  return new Set([...text.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])));
}

export default function ChatPage() {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up("md"));

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState("");
  const [listOpen, setListOpen] = useState(false); // phone: chat list drawer
  // 💻 desktop: chat history panel — hidden by default, toggle with the 🕘 button (remembered)
  const [historyOpen, setHistoryOpen] = useState(() => {
    try {
      return localStorage.getItem("abhisphere.chat.history") === "open";
    } catch {
      return false;
    }
  });
  function toggleHistory() {
    setHistoryOpen((o) => {
      try {
        localStorage.setItem("abhisphere.chat.history", o ? "closed" : "open");
      } catch {
        /* fine */
      }
      return !o;
    });
  }
  useBackButton(listOpen, () => setListOpen(false)); // 📱 phone Back closes the list

  // 👉 swipe RIGHT anywhere on the chat → open your chats (like the ChatGPT/Gemini apps)
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const swipeHandlers = {
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0];
      touchStart.current = { x: t.clientX, y: t.clientY };
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const start = touchStart.current;
      touchStart.current = null;
      if (!start || isDesktop) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      // clearly sideways (not a scroll) and far enough
      if (dx > 70 && Math.abs(dx) > Math.abs(dy) * 2) setListOpen(true);
    },
  };
  const [toDelete, setToDelete] = useState<ConversationSummary | "all" | null>(null);
  const navigate = useSmoothNavigate(); // page changes cross-fade

  // 📚 RAG switch — remembered on this device (a convenience, so localStorage is fine)
  const [useNotes, setUseNotes] = useState<boolean>(() => {
    try {
      return localStorage.getItem("abhisphere.chat.useNotes") === "1";
    } catch {
      return false;
    }
  });
  /** Turn "Use my notes" OFF (and remember it) */
  function notesOff() {
    setUseNotes(false);
    try {
      localStorage.setItem("abhisphere.chat.useNotes", "0");
    } catch {
      /* fine */
    }
  }

  function toggleUseNotes() {
    setUseNotes((on) => {
      try {
        localStorage.setItem("abhisphere.chat.useNotes", on ? "0" : "1");
      } catch {
        /* fine — just not remembered */
      }
      return !on;
    });
  }

  const controllerRef = useRef<AbortController | null>(null);
  const lastActionsRef = useRef<ChatAction[]>([]); // proposals in the latest answer (voice "yes" / "no")
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId; // the CURRENT chat, also inside older callbacks
  const bottomRef = useRef<HTMLDivElement>(null);

  // 🎤 voice → appended to the input box (you review it, then send)
  // 🎧 Voice mode → collected separately and sent by itself when you pause
  const [speechLang] = useSpeechLang();
  const [voiceMode, setVoiceMode] = useState(false);
  const [voicePhase, setVoicePhase] = useState<VoicePhase>("idle");
  const [voiceNote, setVoiceNote] = useState("");
  const voiceModeRef = useRef(false); // callbacks below need the CURRENT value
  const voicePhaseRef = useRef<VoicePhase>("idle");
  const [heard, setHeard] = useState(""); // captions: what you said
  const [aiCaption, setAiCaption] = useState(""); // captions: the AI sentence being spoken
  const setPhase = (p: VoicePhase) => {
    voicePhaseRef.current = p;
    setVoicePhase(p);
  };

  // 🎤 dictation into the box — the app-wide waves bar (✓ keeps the words, ✕ throws them away)
  const dictation = useDictation(speechLang, (text) =>
    setInput((prev) => (prev ? `${prev.trimEnd()} ${text}` : text)),
  );

  // 🎧 Voice mode's ears — a HYBRID, both listen at the same time:
  //   ⚡ the phone's built-in recogniser → fast + accurate, live words (the normal path)
  //   🎙️ our own recorder → only used when the recogniser caught NOTHING (Android drops a lone "hi" / "yes");
  //      then Gemini writes down that clip.
  const transcribeRef = useRef<AbortController | null>(null);
  const heardRef = useRef(""); // words from the built-in recogniser this turn
  const recognizerOnRef = useRef(false); // is the built-in recogniser still running this turn?
  const clipRef = useRef<Blob | null | undefined>(undefined); // the recorder's clip (undefined = still recording)

  const speech = useSpeechRecognition(
    (text) => {
      if (!voiceModeRef.current || voicePhaseRef.current !== "listening") return;
      heardRef.current = `${heardRef.current} ${text}`.trim();
      setHeard(heardRef.current);
    },
    () => {
      recognizerOnRef.current = false;
      if (!voiceModeRef.current || voicePhaseRef.current !== "listening") return;
      const question = heardRef.current.trim();
      if (question) {
        // ⚡ fast path: it understood you → send now, drop the recording
        voice.cancel();
        playChime("send");
        void talk(question);
        return;
      }
      // caught nothing → the recorder decides (it may have your "hi")
      if (clipRef.current !== undefined) fallbackToClip(clipRef.current);
      // else the recorder is still listening → its turn-end comes later
    },
  );

  const voice = useVoiceTurn((clip) => {
    if (!voiceModeRef.current || voicePhaseRef.current !== "listening") return;
    clipRef.current = clip;
    // the recogniser may still be finishing your words → let it answer first (its end handler decides)
    if (recognizerOnRef.current) speech.stop();
    else if (!heardRef.current.trim()) fallbackToClip(clip);
  });

  /** Fallback: the recorder's clip → Gemini → words */
  function fallbackToClip(clip: Blob | null) {
    if (!clip) {
      setVoiceNote("Didn't catch that — tap to talk");
      setPhase("idle");
      return;
    }
    playChime("send");
    void hearAndTalk(clip);
  }

  /** The clip → words (server) → the normal voice turn */
  async function hearAndTalk(clip: Blob) {
    setPhase("thinking");
    setHeard("");
    const controller = new AbortController();
    transcribeRef.current = controller;
    let question = "";
    try {
      question = (await transcribeSpeech(clip, speechLang, controller.signal)).trim();
    } catch (e) {
      if (controller.signal.aborted) return; // cancelled
      setVoiceNote(e instanceof Error ? e.message : "Couldn't hear that — tap to talk");
      setPhase("idle");
      return;
    } finally {
      transcribeRef.current = null;
    }
    if (!voiceModeRef.current || voicePhaseRef.current !== "thinking") return;
    if (!question) {
      setVoiceNote("Didn't catch that — tap to talk");
      setPhase("idle");
      return;
    }
    setHeard(question); // show what it heard while the AI answers
    await talk(question);
  }

  /** Stops both ears without sending anything */
  function stopEars() {
    voice.cancel();
    if (recognizerOnRef.current) speech.stop(); // its end handler ignores it (phase is no longer "listening")
  }

  function listen() {
    stopSpeaking();
    transcribeRef.current?.abort();
    stopEars();
    heardRef.current = "";
    clipRef.current = undefined;
    setHeard("");
    setAiCaption("");
    setVoiceNote("");
    setPhase("listening");
    playChime("start");
    recognizerOnRef.current = true;
    speech.start(speechLang, { continuous: false }); // ⚡ ends by itself when you pause
    void voice.start(); // 🎙️ backup recording
  }

  /** Voice: the question the notes couldn't answer — waiting for "yes, search outside" */
  const pendingOutsideRef = useRef("");
  const [voiceOffer, setVoiceOffer] = useState("");
  const setOffer = (q: string) => {
    pendingOutsideRef.current = q;
    setVoiceOffer(q);
  };

  /** One voice turn: send → wait for the full answer → read it → listen again. */
  async function talk(question: string, notes = useNotes) {
    // ✍️ the last answer proposed something ("Shall I save it?") → "yes" saves it, "no" drops it
    const waiting = lastActionsRef.current.filter((a) => a.status === "pending");
    lastActionsRef.current = [];
    if (waiting.length && (saidYes(question) || saidNo(question))) {
      const yes = saidYes(question);
      setPhase("thinking");
      const ok = (await Promise.all(waiting.map((a) => decide(a.id, yes ? "save" : "cancel")))).every(Boolean);
      if (!voiceModeRef.current) return;
      const reply = !ok ? "Sorry, that didn't work. Please try again." : yes ? "Done, it's saved." : "Okay, I won't save it.";
      setPhase("speaking");
      speakStream(speechLang, {
        id: "voice-mode",
        onSentence: setAiCaption,
        onEnd: () => voiceModeRef.current && listen(),
      }).finish(reply);
      return;
    }
    // "yes" right after "couldn't find it in your notes" → ask the same question WITHOUT notes
    const pending = pendingOutsideRef.current;
    setOffer("");
    if (pending && notes && saidYes(question)) {
      notesOff();
      question = pending;
      notes = false;
    }
    setPhase("thinking");
    // 🗣️ start talking after the FIRST sentence, while the rest is still arriving
    const mouth = speakStream(speechLang, {
      id: "voice-mode",
      onSentence: (sentence) => {
        if (voicePhaseRef.current === "thinking") setPhase("speaking");
        setAiCaption(sentence); // karaoke-style captions
      },
      onEnd: () => voiceModeRef.current && listen(), // 🔁 conversation continues
    });
    const answer = await send(question, notes, (soFar) => {
      if (voiceModeRef.current) mouth.push(soFar);
    });
    if (!voiceModeRef.current) return;
    if (!answer) {
      stopSpeaking();
      setPhase("idle");
      return;
    }
    const offer = notes && notFoundInNotes(answer);
    if (offer) setOffer(question);
    if (voicePhaseRef.current === "thinking") setPhase("speaking");
    mouth.finish(offer ? `${answer} Want me to search outside your notes? Say yes.` : answer);
  }

  // 🎙️ live voice (Wave 6): talk naturally, interrupt any time — falls back to the classic voice mode
  const live = useLiveVoice();
  const [voicePrefs] = useVoicePrefs();
  useEffect(() => {
    setVoiceBusy("classic", voiceMode); // 👂 the wake word steps aside while we listen
    return () => setVoiceBusy("classic", false);
  }, [voiceMode]);
  function startVoiceMode(firstWords?: string) {
    // ✨ the same Siri-style panel as everywhere (over this chat, no full-screen switch)
    if (live.supported && !firstWords) {
      launchLiveVoice();
      return;
    }
    if (live.supported) {
      void live.start(useNotes, firstWords).catch((e: Error) => {
        setError(`Live voice isn't available right now (${e.message}) — using the classic voice mode.`);
        startClassicVoice();
      });
      return;
    }
    startClassicVoice();
  }
  async function endLive() {
    const id = await live.stop();
    await refreshList();
    if (id) void openConversation(id); // what you said + the cards, in the chat
  }

  function startClassicVoice() {
    if (!voice.supported) {
      setError("Voice mode needs a microphone (Chrome on Android, or Safari).");
      return;
    }
    voiceModeRef.current = true;
    setVoiceMode(true);
    listen();
  }

  function exitVoiceMode() {
    if (voiceModeRef.current) playChime("cancel");
    voiceModeRef.current = false;
    setVoiceMode(false);
    setPhase("idle");
    setVoiceNote("");
    transcribeRef.current?.abort();
    if (recognizerOnRef.current) speech.stop();
    voice.release(); // mic fully off
    stopSpeaking();
  }

  /** The big orb: talk / send now / cancel thinking / interrupt and talk */
  function onOrb() {
    const p = voicePhaseRef.current;
    if (p === "listening") {
      // "I'm done" → the recogniser delivers its words; the recorder hands over its clip as a backup
      voice.stop();
      if (recognizerOnRef.current) speech.stop();
    } else if (p === "thinking") {
      transcribeRef.current?.abort();
      stopSpeaking();
      stop(); // cancel the answer
      setPhase("idle");
    } else listen(); // idle, or speaking → interrupt and talk
  }

  /** The mic button: listening → pause (nothing is sent) · otherwise → talk */
  function onMic() {
    if (voicePhaseRef.current === "listening") {
      setHeard("");
      setPhase("idle");
      playChime("stop");
      stopEars(); // throw the recording away
    } else listen();
  }

  // shortcuts from Home: ?notes=1 (ask my notes) · ?dictate=1 (🎤) · ?voice=1 (🎧)
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const voice = params.get("voice");
    const dictate = params.get("dictate");
    const notes = params.get("notes");
    const chatId = params.get("c"); // 🔎 from Search: open that chat
    const ask = params.get("q"); // 🔎 from Search: "Ask the AI" with the words already typed
    // (?voice=1&wake=1 → from the wake word "Hey Aura")
    if (!voice && !dictate && !notes && !chatId && !ask) return;
    setParams({}, { replace: true });
    if (notes) {
      setUseNotes(true);
      try {
        localStorage.setItem("abhisphere.chat.useNotes", "1");
      } catch {
        /* fine */
      }
    }
    if (chatId && /^[a-f0-9]{24}$/.test(chatId)) void openConversation(chatId);
    if (ask) setInput(ask.slice(0, 2000));
    // 👂 from the wake word: give the wake listener a moment to let go of the mic, then Aura greets you
    if (voice === "standard") startClassicVoice(); // live voice unavailable (e.g. Google's free limit) → the standard voice mode
    else if (voice && params.get("wake")) window.setTimeout(() => startVoiceMode(), 450);
    else if (voice) startVoiceMode(params.get("say") ?? undefined);
    else if (dictate && dictation.supported) dictation.start();
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  // the app background pulses while the AI is answering
  useEffect(() => {
    setAmbientBusy(streaming);
    return () => setAmbientBusy(false);
  }, [streaming]);

  // leaving the chat page ends Voice mode (mic + voice off)
  useEffect(() => () => {
    voiceModeRef.current = false;
    stopSpeaking();
    voice.release();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshList = useCallback(async () => {
    try {
      setConversations(await listConversations());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load chats");
    }
  }, []);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  // keep the newest message in view (also while the reply streams in)
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  // leaving the page mid-reply → cancel the request
  useEffect(() => () => controllerRef.current?.abort(), []);

  async function openConversation(id: string) {
    controllerRef.current?.abort();
    setListOpen(false);
    setError("");
    try {
      const c = await getConversation(id);
      setActiveId(c._id);
      setMessages(c.messages);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open chat");
    }
  }

  function newChat() {
    controllerRef.current?.abort();
    setActiveId(null);
    setMessages([]);
    setInput("");
    setError("");
    setListOpen(false);
  }

  /** Sends a message and streams the answer. Returns the full answer ('' if it failed). */
  async function send(text = input, notes = useNotes, onSoFar?: (answerSoFar: string) => void): Promise<string> {
    const message = text.trim();
    if (!message || streaming) return "";
    let answer = "";

    setError("");
    setInput("");
    lastActionsRef.current = [];
    const isNewChat = !activeId; // first answer of a new chat → name it afterwards
    let chatId = activeId;
    // show my message + an empty AI bubble right away; chunks fill the AI bubble
    setMessages((prev) => [...prev, { role: "user", content: message }, { role: "assistant", content: "" }]);
    setStreaming(true);

    const controller = new AbortController();
    controllerRef.current = controller;

    await streamChatMessage(
      { conversationId: activeId ?? undefined, message, useNotes: notes },
      {
        onMeta: (data) => {
          if (typeof data.conversationId === "string") {
            chatId = data.conversationId;
            setActiveId(data.conversationId);
          }
        },
        onChunk: (piece) => {
          answer += piece;
          onSoFar?.(answer);
          setMessages((prev) => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            copy[copy.length - 1] = { ...last, content: last.content + piece };
            return copy;
          });
        },
        onEvent: (name, data) => {
          // RAG: which notes the AI was given → chips under the (still empty) AI bubble
          // ✍️ the AI proposed something → a Save / Cancel card under its answer
          if (name === "action" && data.action && typeof data.action === "object") {
            const action = data.action as ChatAction;
            lastActionsRef.current.push(action);
            setMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              copy[copy.length - 1] = { ...last, actions: [...(last.actions ?? []), action] };
              return copy;
            });
          }
          if (name === "sources" && Array.isArray(data.sources)) {
            const sources = data.sources as ChatMessage["sources"];
            setMessages((prev) => {
              const copy = [...prev];
              copy[copy.length - 1] = { ...copy[copy.length - 1], sources };
              return copy;
            });
          }
        },
        onDone: () => {},
        onError: (msg) => {
          setError(msg);
          // drop the AI bubble if nothing arrived
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            return last?.role === "assistant" && !last.content ? prev.slice(0, -1) : prev;
          });
        },
      },
      controller.signal,
    );

    setStreaming(false);
    controllerRef.current = null;
    void refreshList(); // new chat appears / moves to the top
    // 🏷️ a new chat got its first answer → a short AI title (background; the old title stays if it fails)
    if (isNewChat && chatId && answer) {
      void titleConversation(chatId)
        .then(() => refreshList())
        .catch(() => {});
    }
    return controller.signal.aborted ? "" : answer;
  }

  /** ✍️ Save / Cancel on a card (also used by voice "yes" / "no"). Returns true if it worked. */
  async function decide(actionId: string, decision: "save" | "cancel"): Promise<boolean> {
    const conversationId = activeIdRef.current;
    if (!conversationId) return false;
    const patch = (changes: Partial<ChatAction>) =>
      setMessages((prev) =>
        prev.map((m) =>
          m.actions?.some((a) => a.id === actionId)
            ? { ...m, actions: m.actions.map((a) => (a.id === actionId ? { ...a, ...changes } : a)) }
            : m,
        ),
      );
    if (decision === "save") patch({ status: "saving" });
    try {
      const r = await decideAction(conversationId, actionId, decision);
      patch({ status: r.status, resultNoteId: r.noteId });
      return r.status === (decision === "save" ? "saved" : "cancelled");
    } catch (e) {
      patch({ status: "pending" });
      setError(e instanceof Error ? e.message : "Could not save");
      return false;
    }
  }

  /** "Search outside my notes" — notes OFF, same question again to the normal AI */
  function askOutsideNotes(question: string) {
    notesOff();
    void send(question, false);
  }

  function stop() {
    controllerRef.current?.abort(); // server saves the partial reply (its `finally`)
  }

  async function confirmDelete() {
    const target = toDelete;
    setToDelete(null);
    if (!target) return;
    try {
      if (target === "all") {
        await deleteAllConversations();
        newChat();
      } else {
        await deleteConversation(target._id);
        if (target._id === activeId) newChat();
      }
      await refreshList();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    }
  }

  const list = (
    <ConversationList
      conversations={conversations}
      activeId={activeId}
      onSelect={(id) => void openConversation(id)}
      onNew={newChat}
      onDelete={(c) => setToDelete(c)}
      onDeleteAll={() => setToDelete("all")}
    />
  );

  const activeTitle = conversations.find((c) => c._id === activeId)?.title ?? "New chat";
  const firstName = firstNameOf(getAuth().currentUser);

  // 📱 phones: chat title + "your chats" + "new chat" live in the app's top bar
  usePageHeader(
    isDesktop
      ? {}
      : {
          title: activeTitle,
          actions: (
            <>
              <IconButton onClick={() => setListOpen(true)} aria-label="open chat list">
                <ForumOutlinedIcon />
              </IconButton>
              <IconButton edge="end" onClick={newChat} aria-label="new chat">
                <AddCommentOutlinedIcon />
              </IconButton>
            </>
          ),
        },
    [isDesktop, activeTitle, activeId],
  );

  return (
    <Box
      sx={{
        // fill the screen under the app bar; the message list scrolls, the input stays at the bottom
        // phones: minus the top bar, the tab bar and the page padding
        height: {
          xs: "calc(100dvh - 56px - 24px - var(--bottom-nav, 0px) - env(safe-area-inset-top))",
          md: "calc(100dvh - 64px - 48px)",
        },
        display: "flex",
            gap: 2,
        minHeight: 0,
      }}
    >
      {/* Desktop: chat history slides in from the left when you open it */}
      {isDesktop && (
        <Box
          aria-hidden={!historyOpen}
          sx={{
            width: historyOpen ? 296 : 0, // 280 panel + 16 gap
            flexShrink: 0,
            overflow: "hidden",
            transition: "width .3s cubic-bezier(.2,.8,.2,1)",
          }}
        >
          <Paper
            variant="outlined"
            sx={{
              width: 280,
              height: "100%",
              overflow: "hidden",
              opacity: historyOpen ? 1 : 0,
              transform: historyOpen ? "translateX(0)" : "translateX(-24px)",
              transition: "opacity .25s ease, transform .3s cubic-bezier(.2,.8,.2,1)",
            }}
          >
            {list}
          </Paper>
        </Box>
      )}

      {/* Phone: chat list slides in */}
      {!isDesktop && (
        // drag it LEFT to close (built in); opening = swipe RIGHT on the chat (see onTouchEnd below).
        // Edge-swipe-to-open is off: on Android the screen edge is the system Back gesture.
        <SwipeableDrawer
          anchor="left"
          open={listOpen}
          onOpen={() => setListOpen(true)}
          onClose={() => setListOpen(false)}
          disableSwipeToOpen
          slotProps={{ paper: { sx: { width: "85vw", maxWidth: 320 } } }}
        >
          {list}
        </SwipeableDrawer>
      )}

      <Box
        {...swipeHandlers}
        sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", minHeight: 0 }}
      >
        {/* Desktop header: title · new chat (phones: these are in the app's top bar) */}
        {isDesktop && (
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1, width: "100%", maxWidth: COLUMN, mx: "auto" }}>
          <Tooltip title={historyOpen ? "Hide chat history" : "Show chat history"}>
            <IconButton onClick={toggleHistory} aria-label="toggle chat history" color={historyOpen ? "primary" : "default"}>
              <HistoryIcon />
            </IconButton>
          </Tooltip>
          <Typography variant="subtitle1" fontWeight={600} noWrap sx={{ flex: 1, minWidth: 0 }}>
            {activeTitle}
          </Typography>
          <Tooltip title="New chat">
            <IconButton onClick={newChat} aria-label="new chat">
              <AddCommentOutlinedIcon />
            </IconButton>
          </Tooltip>
        </Stack>
        )}

        {/* Messages */}
        <Box sx={{ flex: 1, overflowY: "auto", minHeight: 0, px: { xs: 0.5, md: 0 } }}>
          {messages.length === 0 ? (
            <Stack justifyContent="center" spacing={2.5} sx={{ height: "100%", maxWidth: COLUMN, mx: "auto", px: { xs: 0.5, sm: 0 } }}>
              <Typography sx={{ fontSize: { xs: 28, md: 36 }, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1.2 }}>
                <Box
                  component="span"
                  sx={{ background: (t) => t.palette.brand.gradient, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}
                >
                  {firstName ? `Hey ${firstName},` : "How can I help?"}
                </Box>
                {firstName && (
                  <Box component="span" sx={{ display: "block", color: "text.disabled" }}>
                    how can I help?
                  </Box>
                )}
              </Typography>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(3, 1fr)" }, gap: 1 }}>
                {SUGGESTIONS.map((s) => (
                  <ButtonBase
                    key={s}
                    onClick={() => void send(s)}
                    sx={{
                      justifyContent: "flex-start",
                      textAlign: "left",
                      p: 1.75,
                      borderRadius: 4,
                      bgcolor: "surface.main",
                      fontSize: 14,
                      lineHeight: 1.4,
                      "&:hover": { bgcolor: "surface.high" },
                    }}
                  >
                    {s}
                  </ButtonBase>
                ))}
              </Box>
            </Stack>
          ) : (
            <Stack spacing={2} sx={{ py: 1, maxWidth: COLUMN, mx: "auto" }}>
              {messages.map((m, i) => {
                const mine = m.role === "user";
                const isTyping = !mine && !m.content && streaming && i === messages.length - 1;
                return (
                  <Box
                    key={i}
                    sx={{
                      display: "flex",
                      justifyContent: mine ? "flex-end" : "flex-start",
                      // ✨ new messages slide in (mine from the right, the AI's from below)
                      animation: `msgIn .35s cubic-bezier(.2,.8,.2,1) backwards`,
                      "@keyframes msgIn": {
                        from: { opacity: 0, transform: mine ? "translateX(12px)" : "translateY(8px)" },
                        to: { opacity: 1, transform: "none" },
                      },
                      "html[data-motion='reduced'] &": { animation: "none" },
                    }}
                  >
                    <Box
                      sx={{
                        maxWidth: mine ? { xs: "85%", sm: "70%" } : "100%",
                        borderBottomRightRadius: mine ? 6 : undefined,
                        borderBottomLeftRadius: mine ? undefined : 6,
                        // me: a soft bubble · AI: plain text on the page (cleaner to read)
                        bgcolor: mine ? "surface.high" : "transparent",
                        color: "text.primary",
                        px: mine ? 2 : 0.5,
                        py: mine ? 1.25 : 0.5,
                        borderRadius: mine ? 5 : 0,
                        overflowWrap: "anywhere",
                        "& p": { my: 0.5 },
                        "& ul, & ol": { my: 0.5, pl: 2.5 },
                        "& pre": { overflowX: "auto" },
                      }}
                    >
                      {mine ? (
                        <Typography sx={{ whiteSpace: "pre-wrap" }}>{m.content}</Typography>
                      ) : isTyping ? (
                        <Typography color="text.secondary">Thinking…</Typography>
                      ) : (
                        <ReactMarkdown>{m.content}</ReactMarkdown>
                      )}
                      {/* 🔊 read this answer aloud (once it has finished streaming) */}
                      {!mine && m.content && !(streaming && i === messages.length - 1) && (
                        <Box sx={{ display: "flex", justifyContent: "flex-end", mt: -0.5, mb: -0.75, mr: -1 }}>
                          <SpeakButton text={m.content} />
                        </Box>
                      )}
                      {/* ✍️ what the AI wants to save — nothing happens until you tap Save */}
                      {!mine &&
                        m.actions?.map((a) => (
                          <ActionCard
                            key={a.id}
                            action={a}
                            onDecide={(d) => void decide(a.id, d)}
                            onOpen={(noteId) =>
                              navigate(
                                a.kind === "add_expense" ? "/dashboard/expenses" : a.kind === "add_debt" ? "/dashboard/expenses/debts" : `/dashboard/notes/${noteId}`,
                              )
                            }
                          />
                        ))}
                      {/* nothing in my notes → one tap to ask the normal AI the same question */}
                      {!mine &&
                        i === messages.length - 1 &&
                        !streaming &&
                        messages[i - 1]?.role === "user" &&
                        notFoundInNotes(m.content) && (
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<TravelExploreIcon />}
                            onClick={() => askOutsideNotes(messages[i - 1].content)}
                            sx={{ mt: 1, borderRadius: 5, textTransform: "none" }}
                          >
                            Search outside my notes
                          </Button>
                        )}
                      {/* RAG sources: [1] Note title — tap to open the note */}
                      {!mine && m.sources && m.sources.length > 0 && (
                        <Stack direction="row" flexWrap="wrap" gap={0.75} sx={{ mt: 1 }}>
                          {m.sources.map((s, n) =>
                            // only show sources the answer actually CITES ([1], [2]…), keep their number
                            !citedNumbers(m.content).has(n + 1) ? null : (
                            <Chip
                              key={s.noteId}
                              size="small"
                              variant="outlined"
                              icon={<MenuBookOutlinedIcon />}
                              label={`[${n + 1}] ${s.title}`}
                              onClick={() => navigate(`/dashboard/notes/${s.noteId}`)}
                              sx={{ maxWidth: "100%" }}
                            />
                            ),
                          )}
                        </Stack>
                      )}
                    </Box>
                  </Box>
                );
              })}
            </Stack>
          )}
          <div ref={bottomRef} />
        </Box>

        {error && (
          <Alert severity="error" onClose={() => setError("")} sx={{ mt: 1, width: "100%", maxWidth: COLUMN, mx: "auto" }}>
            {error}
          </Alert>
        )}
        {voice.error && (
          <Alert severity="warning" sx={{ mt: 1 }}>
            {voice.error}
          </Alert>
        )}

        {/* Input bar — bottom, thumb reach. Enter = send, Shift+Enter = new line */}
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          sx={{ pt: 1, pb: "env(safe-area-inset-bottom)", width: "100%", maxWidth: COLUMN, mx: "auto" }}
        >
          {dictation.active ? (
            <DictationBar talking={dictation.talking} onCancel={dictation.cancel} onDone={dictation.done} />
          ) : (
            // a "composer": what you type on top · tools in one aligned row below
            <Box
              sx={{
                bgcolor: "surface.main",
                borderRadius: 7,
                px: 1,
                pt: 1,
                pb: 0.75,
                border: "1px solid transparent",
                transition: "border-color .2s, box-shadow .2s",
                "&:focus-within": { borderColor: "divider", boxShadow: "0 4px 18px rgba(0,0,0,.12)" },
              }}
            >
              <InputBase
                fullWidth
                multiline
                maxRows={6}
                placeholder={`Ask ${APP_NAME}…`}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send();
                  }
                }}
                inputProps={{ maxLength: 5000, enterKeyHint: "send", "aria-label": "message" }}
                sx={{ px: 1.25, py: 0.75, fontSize: 16, lineHeight: 1.5 }}
              />
              <Stack direction="row" alignItems="center" spacing={0.5} sx={{ mt: 0.5 }}>
                {/* 📚 answer from my notes */}
                <Tooltip title={useNotes ? "Answering from your notes — tap to turn off" : "Answer from my notes"}>
                  <Chip
                    icon={<MenuBookOutlinedIcon />}
                    label="Notes"
                    color={useNotes ? "primary" : "default"}
                    variant={useNotes ? "filled" : "outlined"}
                    onClick={toggleUseNotes}
                    aria-pressed={useNotes}
                    sx={{ height: 36, borderRadius: 999 }}
                  />
                </Tooltip>
                <Box sx={{ flex: 1 }} />
                {/* 🎤 dictate into the box */}
                {dictation.supported && !streaming && (
                  <Tooltip title="Dictate">
                    <IconButton aria-label="dictate" onClick={dictation.start}>
                      <MicNoneOutlinedIcon />
                    </IconButton>
                  </Tooltip>
                )}
                {/* the round button: stop · send · or 🎧 voice conversation (empty box) */}
                {streaming ? (
                  <IconButton aria-label="stop" onClick={stop} sx={roundButton}>
                    <StopIcon />
                  </IconButton>
                ) : input.trim() || !voice.supported ? (
                  <IconButton aria-label="send" type="submit" disabled={!input.trim()} sx={roundButton}>
                    <ArrowUpwardIcon />
                  </IconButton>
                ) : (
                  <Tooltip title={`Talk with ${APP_NAME}`}>
                    <IconButton aria-label="start voice conversation" onClick={() => startVoiceMode()} sx={roundButton}>
                      <GraphicEqIcon />
                    </IconButton>
                  </Tooltip>
                )}
              </Stack>
            </Box>
          )}
        </Box>
      </Box>

      {/* 🎧 full-screen voice conversation */}
      <VoiceScreen
        open={voiceMode}
        phase={voicePhase}
        heard={[heard, speech.interim].filter(Boolean).join(" ")}
        talking={voice.talking}
        aiCaption={aiCaption}
        note={voiceNote || voice.error}
        useNotes={useNotes}
        offer={voiceOffer ? { label: "Search outside my notes", onClick: () => {
                stopEars(); // the tap IS the answer — stop listening
                void talk("yes");
              } } : undefined}
        onOrb={onOrb}
        onMic={onMic}
        onExit={exitVoiceMode}
      />

      {/* 🎙️ live voice — same sphere, real-time */}
      <VoiceScreen
        open={live.active}
        live
        name={voicePrefs.assistantName || APP_NAME}
        phase={live.phase}
        heard={live.heard}
        talking={live.talking}
        aiCaption={live.caption}
        note={live.note || (live.muted ? "Muted — tap the mic to talk" : "")}
        useNotes={useNotes}
        onOrb={live.toggleMic}
        onMic={live.toggleMic}
        onExit={() => void endLive()}
      >
        {/* 🔊 volume (the phone's buttons change CALL volume while live voice is on) */}
        <Stack direction="row" alignItems="center" spacing={1.5} sx={{ position: "relative", px: 4, pb: 1, maxWidth: 420, mx: "auto", width: "100%", color: "rgba(255,255,255,.7)" }}>
          <VolumeDownIcon fontSize="small" />
          <Slider
            aria-label="voice volume"
            size="small"
            min={0.3}
            max={3}
            step={0.1}
            value={live.volume}
            onChange={(_, v) => live.setVolume(v as number)}
            sx={{ color: "#fff" }}
          />
          <VolumeUpIcon fontSize="small" />
          <IconButton
            aria-label={live.headphones ? "headphones mode on" : "headphones mode off"}
            onClick={() => void live.setHeadphones(!live.headphones)}
            sx={{ color: live.headphones ? "#3fe0ff" : "rgba(255,255,255,.5)" }}
          >
            <HeadphonesIcon fontSize="small" />
          </IconButton>
        </Stack>
        {live.actions.length > 0 && (
          <Box sx={{ position: "relative", px: 2, pb: 1.5, maxHeight: "34dvh", overflowY: "auto", display: "flex", flexDirection: "column", gap: 1, "& > *": { bgcolor: "background.paper", color: "text.primary", borderRadius: 3 } }}>
            {live.actions.slice(-3).map((a) => (
              <ActionCard
                key={a.id}
                action={a}
                onDecide={(d) => void live.decide(a, d)}
                onOpen={(noteId) => {
                  void endLive();
                  navigate(a.kind === "add_expense" ? "/dashboard/expenses" : a.kind === "add_debt" ? "/dashboard/expenses/debts" : `/dashboard/notes/${noteId}`);
                }}
              />
            ))}
          </Box>
        )}
      </VoiceScreen>

      <Dialog open={toDelete !== null} onClose={() => setToDelete(null)}>
        <DialogTitle>{toDelete === "all" ? "Delete all chats?" : "Delete chat?"}</DialogTitle>
        <DialogContent>
          {toDelete === "all"
            ? "Every conversation will be permanently deleted."
            : `“${toDelete?.title}” will be permanently deleted.`}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setToDelete(null)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={() => void confirmDelete()}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
