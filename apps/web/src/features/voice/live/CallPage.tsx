import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Alert, Box, ButtonBase, Stack, Typography } from "@mui/material";
import CallIcon from "@mui/icons-material/Call";
import CallEndIcon from "@mui/icons-material/CallEnd";
import VoiceScreen from "../../chat/components/VoiceScreen";
import ActionCard from "../../chat/components/ActionCard";
import { useVoicePrefs } from "../voice-prefs";
import { useLiveVoice } from "./useLiveVoice";
import type { CallKind } from "./api";

/** a soft phone ring made in the browser (no sound file): two tones, twice, every 3 s */
function useRingtone(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
    } catch {
      return;
    }
    const ring = () => {
      if (!ctx || ctx.state !== "running") return;
      const t = ctx.currentTime;
      for (const start of [0, 0.5]) {
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t + start);
        g.gain.linearRampToValueAtTime(0.25, t + start + 0.03);
        g.gain.setValueAtTime(0.25, t + start + 0.35);
        g.gain.linearRampToValueAtTime(0, t + start + 0.4);
        g.connect(ctx.destination);
        for (const f of [440, 480]) {
          const o = ctx.createOscillator();
          o.frequency.value = f;
          o.connect(g);
          o.start(t + start);
          o.stop(t + start + 0.42);
        }
      }
      navigator.vibrate?.([700, 300, 700]);
    };
    void ctx.resume().then(ring).catch(() => {});
    const timer = window.setInterval(ring, 3000);
    return () => {
      window.clearInterval(timer);
      navigator.vibrate?.(0);
      void ctx?.close();
    };
  }, [on]);
}

const WHERE: Record<CallKind, (id: string) => string> = {
  task: (id) => `/dashboard/notes/${id}`,
  debt: () => "/dashboard/expenses/debts",
  vault: (id) => `/dashboard/vault/${id}`,
};

/**
 * 📞 A reminder call: rings → Answer → the AI tells you the reminder out loud and you can talk back
 * ("done", "snooze 30 minutes", "what else is due today?"). Opened from the call-style notification.
 */
export default function CallPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const kind = params.get("k") as CallKind | null;
  const id = params.get("id") ?? "";
  const valid = (kind === "task" || kind === "debt" || kind === "vault") && /^[a-f0-9]{24}$/.test(id);
  const live = useLiveVoice();
  const [prefs] = useVoicePrefs();
  const [answered, setAnswered] = useState(false);
  const [error, setError] = useState("");
  const name = prefs.assistantName?.trim() || "Aura";
  // 📵 a call you already answered / declined never rings again (e.g. after pressing Back)
  const doneKey = `aura.call.done.${kind}.${id}`;
  const [done] = useState(() => {
    try {
      return sessionStorage.getItem(doneKey) === "1";
    } catch {
      return false;
    }
  });
  const markDone = () => {
    try {
      sessionStorage.setItem(doneKey, "1");
    } catch {
      /* fine */
    }
  };
  useEffect(() => {
    if (done && valid && kind) navigate(WHERE[kind](id), { replace: true });
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps
  useRingtone(valid && !answered && !done);

  const leave = useRef(false);
  async function hangUp() {
    if (leave.current) return;
    leave.current = true;
    markDone();
    await live.stop();
    navigate(valid && kind ? WHERE[kind](id) : "/dashboard", { replace: true });
  }

  async function answer() {
    if (!valid || !kind) return;
    setAnswered(true);
    markDone();
    try {
      await live.start(true, undefined, { kind, id });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't connect the call");
      setAnswered(false);
    }
  }

  if (!valid) return <Alert severity="error">This reminder call link isn't valid.</Alert>;
  if (done && !answered) return null; // already handled → on the way to the item

  if (answered && live.active)
    return (
      <VoiceScreen
        open
        live
        name={name}
        phase={live.phase}
        heard={live.heard}
        talking={live.talking}
        aiCaption={live.caption}
        note={live.note || (live.muted ? "Muted — tap the mic to talk" : "")}
        useNotes
        onOrb={live.toggleMic}
        onMic={live.toggleMic}
        onExit={() => void hangUp()}
      >
        {live.actions.length > 0 && (
          <Box sx={{ position: "relative", px: 2, pb: 1.5, display: "flex", flexDirection: "column", gap: 1, "& > *": { bgcolor: "background.paper", color: "text.primary", borderRadius: 3 } }}>
            {live.actions.slice(-2).map((a) => (
              <ActionCard key={a.id} action={a} onDecide={(d) => void live.decide(a, d)} onOpen={() => void hangUp()} />
            ))}
          </Box>
        )}
      </VoiceScreen>
    );

  // ☎️ ringing
  return (
    <Box
      sx={{
        position: "fixed",
        inset: 0,
        zIndex: 1400,
        bgcolor: "#05060a",
        color: "#fff",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "space-between",
        pt: "calc(72px + env(safe-area-inset-top))",
        pb: "calc(64px + env(safe-area-inset-bottom))",
        background: "radial-gradient(60% 45% at 50% 35%, #3b2a8a 0%, #05060a 70%)",
      }}
    >
      <Stack alignItems="center" spacing={1.5}>
        <Box
          sx={{
            width: 112,
            height: 112,
            borderRadius: "50%",
            display: "grid",
            placeItems: "center",
            fontSize: 48,
            background: "linear-gradient(135deg,#5b8cff,#a259ff)",
            animation: "ring 1.6s ease-in-out infinite",
            "@keyframes ring": { "0%,100%": { boxShadow: "0 0 0 0 rgba(162,89,255,.55)" }, "50%": { boxShadow: "0 0 0 26px rgba(162,89,255,0)" } },
          }}
        >
          ✨
        </Box>
        <Typography sx={{ fontSize: 28, fontWeight: 600 }}>{name}</Typography>
        <Typography sx={{ color: "rgba(255,255,255,.6)" }}>Reminder call…</Typography>
        {error && (
          <Alert severity="error" sx={{ mt: 2, mx: 2 }}>
            {error}
          </Alert>
        )}
      </Stack>

      <Stack direction="row" spacing={9}>
        {[
          { label: "Decline", icon: <CallEndIcon sx={{ fontSize: 34 }} />, bg: "#ff3b30", onClick: () => void hangUp() },
          { label: answered ? "Connecting…" : "Answer", icon: <CallIcon sx={{ fontSize: 34 }} />, bg: "#34c759", onClick: () => void answer() },
        ].map((b) => (
          <Stack key={b.label} alignItems="center" spacing={1}>
            <ButtonBase aria-label={b.label} onClick={b.onClick} disabled={answered} sx={{ width: 76, height: 76, borderRadius: "50%", bgcolor: b.bg, color: "#fff" }}>
              {b.icon}
            </ButtonBase>
            <Typography variant="body2">{b.label}</Typography>
          </Stack>
        ))}
      </Stack>
    </Box>
  );
}
