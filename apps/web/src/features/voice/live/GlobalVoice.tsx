import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Button, IconButton, Snackbar, Stack, Typography } from "@mui/material";
import MicIcon from "@mui/icons-material/Mic";
import MicOffIcon from "@mui/icons-material/MicOff";
import CloseIcon from "@mui/icons-material/Close";
import { useBackButton } from "../../../lib/useBackButton";
import ActionCard from "../../chat/components/ActionCard";
import type { VoicePhase } from "../../chat/components/VoiceScreen";
import { useVoicePrefs } from "../voice-prefs";
import { useLiveVoice } from "./useLiveVoice";
import { onLaunchLiveVoice } from "./voice-launcher";

/** colours per moment — you = warm, the assistant = cool (same as the full voice screen) */
const GLOW: Record<VoicePhase, [string, string, string]> = {
  listening: ["#ff7a59", "#ff3d8b", "#ffc15e"],
  speaking: ["#5b8cff", "#a259ff", "#3fe0ff"],
  thinking: ["#a259ff", "#ff3d8b", "#3fe0ff"],
  idle: ["#6b7280", "#4b5563", "#9ca3af"],
};

/**
 * ✨ Siri-style live voice over WHATEVER screen you're on — "Hey Aura" opens it at the bottom with a soft
 * glow, no page change. Talk, interrupt, say "yes" to save; ✕ ends it (the talk is saved in Chats).
 */
export default function GlobalVoice() {
  const live = useLiveVoice();
  const [prefs] = useVoicePrefs();
  const navigate = useNavigate();
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const activeRef = useRef(live.active);
  activeRef.current = live.active;
  const startRef = useRef(live.start);
  startRef.current = live.start;
  const name = prefs.assistantName?.trim() || "Aura";

  useEffect(
    () =>
      onLaunchLiveVoice(({ fromWakeWord }) => {
        if (busy.current || activeRef.current) return; // already starting / talking → no second session
        busy.current = true;
        window.setTimeout(() => (busy.current = false), 4000);
        setSaved(null);
        setError("");
        const go = () => void startRef.current(true).catch((e: Error) => setError(e.message));
        // wake word: a moment for its listener to let go of the mic · button: right away (inside the tap)
        if (fromWakeWord) window.setTimeout(go, 450);
        else go();
      }),
    [],
  );

  async function end() {
    const id = await live.stop();
    if (id) setSaved(id);
  }
  useBackButton(live.active, () => void end());

  const [c1, c2, c3] = GLOW[live.phase];
  const talkingNow = live.phase === "listening" && live.talking;
  const label = live.phase === "listening" ? "You" : live.phase === "speaking" ? name : live.phase === "thinking" ? "" : "";
  const text =
    live.phase === "speaking"
      ? live.caption
      : live.phase === "listening"
        ? live.heard || (talkingNow ? "I'm hearing you…" : "Listening…")
        : live.phase === "thinking"
          ? live.heard
            ? `“${live.heard}”`
            : "Connecting…"
          : live.note || (live.muted ? "Muted — tap the mic to talk" : "");
  const pending = live.actions.filter((a) => a.status !== "cancelled").slice(-1);
  // 🛟 live voice not available (Google's free live limit, connection…) → one tap to the standard voice mode
  const limited = /free voice limit|quota/i.test(live.note);
  async function openStandard() {
    await live.stop();
    navigate("/dashboard/chat?voice=standard");
  }

  return (
    <>
      {live.active && (
        <>
          {/* 🌈 the edge glow at the bottom of the screen (like Siri) */}
          <Box
            aria-hidden
            sx={{
              position: "fixed",
              left: 0,
              right: 0,
              bottom: 0,
              height: "45vh",
              zIndex: 1390,
              pointerEvents: "none",
              background: `radial-gradient(70% 60% at 50% 100%, ${c1}66 0%, ${c2}33 40%, transparent 75%)`,
              transition: "background 0.8s ease",
              animation: "gvGlowIn .5s ease-out",
              "@keyframes gvGlowIn": { from: { opacity: 0 }, to: { opacity: 1 } },
            }}
          />
          <Box
            role="dialog"
            aria-label={`${name} voice`}
            sx={{
              position: "fixed",
              left: 8,
              right: 8,
              bottom: "calc(10px + env(safe-area-inset-bottom))",
              zIndex: 1400,
              maxWidth: 560,
              mx: "auto",
              animation: "gvIn .42s cubic-bezier(.2,.9,.25,1.15)",
              "@keyframes gvIn": { from: { opacity: 0, transform: "translateY(40px) scale(.96)" }, to: { opacity: 1, transform: "none" } },
            }}
          >
            {limited && (
              <Button
                fullWidth
                variant="contained"
                disableElevation
                onClick={() => void openStandard()}
                sx={{ mb: 1, borderRadius: 5, textTransform: "none", bgcolor: "#fff", color: "#111", "&:hover": { bgcolor: "#eee" } }}
              >
                🎙️ Use standard voice instead
              </Button>
            )}
            {pending.map((a) => (
              <Box key={a.id} sx={{ mb: 1, borderRadius: 3, overflow: "hidden", bgcolor: "background.paper", boxShadow: 6 }}>
                <ActionCard action={a} onDecide={(d) => void live.decide(a, d)} onOpen={() => void end()} />
              </Box>
            ))}
            <Box
              sx={{
                position: "relative",
                borderRadius: "28px",
                p: "2px", // the glowing rim
                background: `linear-gradient(120deg, ${c1}, ${c2}, ${c3}, ${c1})`,
                backgroundSize: "300% 300%",
                animation: "gvRim 4s linear infinite",
                "@keyframes gvRim": { "0%": { backgroundPosition: "0% 50%" }, "100%": { backgroundPosition: "300% 50%" } },
                boxShadow: `0 10px 40px ${c2}55`,
                transition: "box-shadow .8s",
              }}
            >
              <Stack
                direction="row"
                alignItems="center"
                spacing={1.5}
                sx={{ borderRadius: "26px", bgcolor: "rgba(12,12,20,.88)", backdropFilter: "blur(18px)", color: "#fff", px: 1.5, py: 1.25, minHeight: 72 }}
              >
                {/* the orb */}
                <Box
                  onClick={live.toggleMic}
                  sx={{
                    width: 46,
                    height: 46,
                    flexShrink: 0,
                    borderRadius: "50%",
                    cursor: "pointer",
                    background: `conic-gradient(from 0deg, ${c1}, ${c2}, ${c3}, ${c1})`,
                    animation: `gvSpin ${live.phase === "thinking" ? 1.2 : live.phase === "speaking" ? 2.2 : 4}s linear infinite`,
                    transform: `scale(${talkingNow ? 1.15 : live.phase === "speaking" ? 1.06 : live.phase === "idle" ? 0.85 : 1})`,
                    transition: "transform .18s ease, background .8s",
                    boxShadow: `0 0 18px ${c1}aa`,
                    "@keyframes gvSpin": { to: { rotate: "360deg" } },
                  }}
                />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  {label && <Typography sx={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", color: c1, transition: "color .8s" }}>{label}</Typography>}
                  <Typography
                    sx={{
                      fontSize: 16,
                      lineHeight: 1.35,
                      color: "rgba(255,255,255,.95)",
                      display: "-webkit-box",
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {text}
                  </Typography>
                </Box>
                <IconButton aria-label={live.muted ? "unmute" : "mute"} onClick={live.toggleMic} sx={{ color: "#fff", bgcolor: "rgba(255,255,255,.1)" }}>
                  {live.muted ? <MicOffIcon /> : <MicIcon />}
                </IconButton>
                <IconButton aria-label="end" onClick={() => void end()} sx={{ color: "#ff6b61", bgcolor: "rgba(255,69,58,.18)" }}>
                  <CloseIcon />
                </IconButton>
              </Stack>
            </Box>
          </Box>
        </>
      )}
      <Snackbar
        open={!!saved || !!error}
        autoHideDuration={5000}
        onClose={() => {
          setSaved(null);
          setError("");
        }}
        message={error ? `Live voice isn't available: ${error}` : "Saved in Chats"}
        action={
          error ? (
            <Button
              size="small"
              onClick={() => {
                setError("");
                navigate("/dashboard/chat?voice=standard");
              }}
            >
              Standard voice
            </Button>
          ) : saved ? (
            <Button
              size="small"
              onClick={() => {
                navigate(`/dashboard/chat?c=${saved}`);
                setSaved(null);
              }}
            >
              Open
            </Button>
          ) : undefined
        }
        sx={{ bottom: { xs: "calc(var(--bottom-nav, 0px) + 16px)" } }}
      />
    </>
  );
}
