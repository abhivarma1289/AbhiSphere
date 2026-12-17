import { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, IconButton, Popover, Tooltip, Typography } from "@mui/material";
import HearingIcon from "@mui/icons-material/Hearing";
import HearingDisabledIcon from "@mui/icons-material/HearingDisabled";
import { useNavigate } from "react-router-dom";
import { getSpeechRecognition, type SpeechRecognition } from "../speech-types";
import { useVoicePrefs } from "../voice-prefs";
import { isVoiceBusy, onVoiceBusy } from "../voice-busy";
import { isAppLocked, onAppLockState } from "../../applock/lock";
import { useSpeechLang } from "../speech-langs";
import { wakeMatch } from "./wakeMatch";
import { playChime } from "../sounds";
import { launchLiveVoice } from "../live/voice-launcher";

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
  const [heardNow, setHeardNow] = useState(""); // 🔍 last words it heard (shown when you tap 👂)
  const [problem, setProblem] = useState("");
  const [panel, setPanel] = useState<HTMLElement | null>(null);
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
    // 🔒 on-device recognition only if Chrome says this language is installed — else the normal one
    let local = false;
    const Ctor = Recognition as unknown as { available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string> };
    let backoff = 300;
    let restartTimer: number | undefined;
    let fireTimer: number | undefined;

    // like Siri / Gemini: "Hey Aura" → chime → Aura greets you → THEN you talk (nothing half-heard is sent)
    const fire = () => {
      alive = false;
      try {
        rec?.abort();
      } catch {
        /* fine */
      }
      setRunning(false);
      playChime("start"); // "I heard you"
      launchLiveVoice({ fromWakeWord: true }); // ✨ opens over the current screen (no page change)
    };

    const begin = () => {
      if (!alive) return;
      const r = new Recognition();
      rec = r;
      r.lang = lang;
      r.continuous = true;
      r.interimResults = true;
      r.maxAlternatives = 5; // 🎯 from further away "Aura" is often the 2nd or 3rd guess — check them all
      // 🔒 on the phone itself where Chrome can (newer Chrome) — nothing leaves the device
      if (local && "processLocally" in r) (r as unknown as { processLocally: boolean }).processLocally = true;
      r.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          setHeardNow(res[0].transcript.slice(-80));
          setProblem("");
          let m: ReturnType<typeof wakeMatch> = null;
          for (let a = 0; a < res.length && !m; a++) m = wakeMatch(res[a].transcript, nameRef.current);
          if (!m) continue;
          window.clearTimeout(fireTimer);
          return fire();
        }
      };
      r.onerror = (e) => {
        if (local && e.error !== "no-speech" && e.error !== "aborted") {
          local = false; // on-device didn't work → use the normal recogniser
          return;
        }
        if (e.error === "not-allowed") {
          alive = false;
          setProblem("The microphone is blocked for this site — allow it in Chrome's site settings (🔒 next to the address).");
          setPaused(true);
        } else if (e.error === "service-not-allowed" || e.error === "language-not-supported") {
          setProblem(`Speech recognition isn't available here (${e.error}).`);
          backoff = 10_000;
        } else if (e.error === "network") {
          setProblem("No connection to the speech service — retrying…");
          backoff = Math.min(backoff * 2, 30_000);
        } else if (e.error !== "no-speech" && e.error !== "aborted") setProblem(`Listening stopped (${e.error}) — retrying…`);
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
    // ask Chrome (newer versions) if this language runs on the phone — but never let that question block listening
    let started = false;
    const go = () => {
      if (started) return;
      started = true;
      begin();
    };
    const guard = window.setTimeout(go, 1200);
    try {
      const q = Ctor.available?.({ langs: [lang], processLocally: true });
      if (q && typeof q.then === "function")
        q.then((a) => {
          local = a === "available";
        })
          .catch(() => {})
          .finally(() => {
            window.clearTimeout(guard);
            go();
          });
      else {
        window.clearTimeout(guard);
        go();
      }
    } catch {
      window.clearTimeout(guard);
      go();
    }
    return () => {
      alive = false;
      window.clearTimeout(guard);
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
    <>
      <Tooltip title={paused ? "Wake word paused" : `Listening for "Hey ${name}"`}>
        <IconButton aria-label="wake word" onClick={(e) => setPanel(e.currentTarget)}>
          {paused ? <HearingDisabledIcon /> : <HearingIcon color={problem ? "warning" : running ? "primary" : "inherit"} />}
        </IconButton>
      </Tooltip>
      <Popover open={!!panel} anchorEl={panel} onClose={() => setPanel(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }}>
        <Box sx={{ p: 2, width: 280 }}>
          <Typography variant="subtitle2">👂 Wake word</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {paused ? "Paused." : running ? `Listening — say "Hey ${name}".` : "Waiting (the app must be open, unlocked, not in a voice chat)."}
          </Typography>
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1.5 }}>
            Last heard:
          </Typography>
          <Typography variant="body2" sx={{ fontStyle: "italic", minHeight: 20 }}>
            {heardNow ? `“${heardNow}”` : "— nothing yet —"}
          </Typography>
          {problem && (
            <Alert severity="warning" sx={{ mt: 1.5 }}>
              {problem}
            </Alert>
          )}
          <Button size="small" onClick={() => setPaused((p) => !p)} sx={{ mt: 1.5, textTransform: "none" }}>
            {paused ? "Resume listening" : "Pause"}
          </Button>
        </Box>
      </Popover>
    </>
  );
}
