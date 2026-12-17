import { useEffect, useRef, useState } from "react";
import { IconButton, Tooltip } from "@mui/material";
import HearingIcon from "@mui/icons-material/Hearing";
import HearingDisabledIcon from "@mui/icons-material/HearingDisabled";
import { useNavigate } from "react-router-dom";
import { getSpeechRecognition, type SpeechRecognition } from "../speech-types";
import { useVoicePrefs } from "../voice-prefs";
import { isVoiceBusy, onVoiceBusy } from "../voice-busy";
import { isAppLocked, onAppLockState } from "../../applock/lock";
import { useSpeechLang } from "../speech-langs";
import { wakeMatch } from "./wakeMatch";

/**
 * 👂 "Hey Aura" (or your own name for it) — while AuraOrbit is OPEN on screen.
 * Listens with the phone's speech recogniser (on the device itself where Chrome supports it).
 * Steps aside when the app is hidden, locked, or a voice chat is already using the mic.
 * (A website can't listen in the background or with the screen off — only a native app can.)
 */
export default function WakeWord() {
  const [prefs] = useVoicePrefs();
  const [lang] = useSpeechLang();
  const navigate = useNavigate();
  const [paused, setPaused] = useState(false);
  const [running, setRunning] = useState(false);
  const [tick, setTick] = useState(0); // re-check when visibility / busy / lock change
  const Recognition = getSpeechRecognition();
  const name = prefs.assistantName?.trim() || "Aura";
  const wanted = prefs.wakeWord && !!Recognition && !paused;

  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    document.addEventListener("visibilitychange", bump);
    const a = onVoiceBusy(bump);
    const b = onAppLockState(bump);
    return () => {
      document.removeEventListener("visibilitychange", bump);
      a();
      b();
    };
  }, []);

  const nameRef = useRef(name);
  nameRef.current = name;

  useEffect(() => {
    if (!wanted || !Recognition || document.visibilityState !== "visible" || isVoiceBusy() || isAppLocked()) {
      setRunning(false);
      return;
    }
    let alive = true;
    let rec: SpeechRecognition | null = null;
    let backoff = 300;
    let restartTimer: number | undefined;
    let pending: { rest: string; at: number } | null = null;
    let fireTimer: number | undefined;

    const fire = (rest: string) => {
      alive = false;
      try {
        rec?.abort();
      } catch {
        /* fine */
      }
      setRunning(false);
      const q = new URLSearchParams({ voice: "1" });
      if (rest.trim()) q.set("say", rest.trim().slice(0, 300));
      navigate(`/dashboard/chat?${q}`);
    };

    const begin = () => {
      if (!alive) return;
      const r = new Recognition();
      rec = r;
      r.lang = lang;
      r.continuous = true;
      r.interimResults = true;
      // 🔒 on the phone itself where Chrome can (newer Chrome) — nothing leaves the device
      if ("processLocally" in r) (r as unknown as { processLocally: boolean }).processLocally = true;
      r.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          const m = wakeMatch(res[0].transcript, nameRef.current);
          if (!m) continue;
          // heard the name → wait for the end of the sentence ("…what's due today?"), max 1.6 s
          pending = { rest: m.rest, at: Date.now() };
          window.clearTimeout(fireTimer);
          if (res.isFinal) return fire(m.rest);
          fireTimer = window.setTimeout(() => pending && fire(pending.rest), 1600);
        }
      };
      r.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          alive = false;
          setPaused(true); // mic blocked → stop trying
        } else if (e.error === "network") backoff = Math.min(backoff * 2, 30_000);
      };
      r.onend = () => {
        if (!alive) return;
        restartTimer = window.setTimeout(begin, backoff); // recognisers stop after a while — start again
      };
      try {
        r.start();
        setRunning(true);
        backoff = 300;
      } catch {
        restartTimer = window.setTimeout(begin, 1000);
      }
    };
    begin();
    return () => {
      alive = false;
      window.clearTimeout(restartTimer);
      window.clearTimeout(fireTimer);
      try {
        rec?.abort();
      } catch {
        /* fine */
      }
      setRunning(false);
    };
  }, [wanted, Recognition, lang, tick, navigate]);

  if (!prefs.wakeWord || !Recognition) return null;
  return (
    <Tooltip title={paused ? `Wake word paused — tap to listen for "Hey ${name}"` : `Listening for "Hey ${name}" — tap to pause`}>
      <IconButton aria-label={paused ? "resume wake word" : "pause wake word"} onClick={() => setPaused((p) => !p)}>
        {paused ? <HearingDisabledIcon /> : <HearingIcon color={running ? "primary" : "inherit"} />}
      </IconButton>
    </Tooltip>
  );
}

