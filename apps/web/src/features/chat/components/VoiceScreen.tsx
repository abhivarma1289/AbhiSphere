import { useEffect, useRef, useState } from "react";
import { Box, Button, ButtonBase, Dialog, IconButton, Stack, Typography } from "@mui/material";
import TravelExploreIcon from "@mui/icons-material/TravelExplore";
import { stopSpeaking } from "../../voice/speaker";
import CloseIcon from "@mui/icons-material/Close";
import MicIcon from "@mui/icons-material/Mic";
import MicOffIcon from "@mui/icons-material/MicOff";
import { useBackButton } from "../../../lib/useBackButton";
import { APP_NAME } from "../../../config/brand";

export type VoicePhase = "idle" | "listening" | "thinking" | "speaking";

/** Colours per moment: you = warm, AI = cool, thinking = a mix of both. */
const PALETTE: Record<VoicePhase, { c1: string; c2: string; c3: string; glow: string }> = {
  listening: { c1: "#ff7a59", c2: "#ff3d8b", c3: "#ffc15e", glow: "#ff5f6d" },
  speaking: { c1: "#5b8cff", c2: "#a259ff", c3: "#3fe0ff", glow: "#6a5cff" },
  thinking: { c1: "#a259ff", c2: "#ff3d8b", c3: "#3fe0ff", glow: "#8a5cff" },
  idle: { c1: "#6b7280", c2: "#4b5563", c3: "#9ca3af", glow: "#4b5563" },
};

const PILL: Record<VoicePhase, string> = {
  idle: "Paused",
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Speaking",
};

/** How lively the sphere is in each moment (seconds per loop). */
const SPEED: Record<VoicePhase, { flow: number; breathe: number; scale: number }> = {
  idle: { flow: 14, breathe: 5, scale: 0.92 },
  listening: { flow: 5, breathe: 1.4, scale: 1 },
  thinking: { flow: 2.5, breathe: 2.2, scale: 0.9 },
  speaking: { flow: 4, breathe: 0.9, scale: 1.04 },
};

type Props = {
  open: boolean;
  phase: VoicePhase;
  heard: string; // live words while YOU speak
  aiCaption: string; // the sentence the AI is saying now
  note?: string; // e.g. "Didn't catch that"
  talking?: boolean; // your voice is coming in right now (the sphere reacts)
  useNotes: boolean;
  /** e.g. "Search outside my notes" after the notes had no answer */
  offer?: { label: string; onClick: () => void };
  onOrb: () => void; // talk / send now / interrupt
  onMic: () => void; // pause ↔ listen
  onExit: () => void;
  /** 🎙️ live voice: captions stream in (no "previous sentence"), the pill says Live */
  live?: boolean;
  /** the assistant's name ("Aura") */
  name?: string;
  /** e.g. Save / Cancel cards, above the buttons */
  children?: React.ReactNode;
};

const glass = {
  width: 60,
  height: 60,
  color: "#fff",
  bgcolor: "rgba(255,255,255,.10)",
  border: "1px solid rgba(255,255,255,.10)",
  backdropFilter: "blur(10px)",
  "&:hover": { bgcolor: "rgba(255,255,255,.16)" },
} as const;

/**
 * 🎧 Full-screen voice conversation — clean, dark, one glowing sphere.
 * Warm sphere = you're talking · cool sphere = the AI is talking.
 */
export default function VoiceScreen({ open, phase, heard, aiCaption, note, talking, useNotes, offer, onOrb, onMic, onExit, live, name, children }: Props) {
  useBackButton(open, onExit); // 📱 phone Back = end
  const p = PALETTE[phase];
  // your voice coming in → the sphere swells and moves faster (so you SEE it's hearing you)
  const sp = phase === "listening" && talking ? { flow: 3, breathe: 0.7, scale: 1.1 } : SPEED[phase];

  // keep the PREVIOUS AI sentence (shown dimmed above the current one)
  const [prevCaption, setPrevCaption] = useState("");
  const lastCaption = useRef("");
  useEffect(() => {
    if (phase !== "speaking") {
      setPrevCaption("");
      lastCaption.current = "";
      return;
    }
    if (live) return; // live captions grow in place
    if (aiCaption && aiCaption !== lastCaption.current) {
      setPrevCaption(lastCaption.current);
      lastCaption.current = aiCaption;
    }
  }, [aiCaption, phase, live]);

  const who = phase === "listening" ? "You" : phase === "speaking" ? name || APP_NAME : "";
  const fade = "background-color 1s ease, background 1s ease, box-shadow 1s ease";

  return (
    <Dialog
      open={open}
      onClose={onExit}
      fullScreen
      slotProps={{ paper: { sx: { bgcolor: "#000", color: "#fff", backgroundImage: "none", overflow: "hidden" } } }}
    >
      {/* one soft glow behind the sphere */}
      <Box
        aria-hidden
        sx={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(60% 45% at 50% 42%, ${p.glow} 0%, transparent 70%)`,
          opacity: 0.55,
          transition: fade,
          pointerEvents: "none",
        }}
      />

      {/* status pill */}
      <Stack alignItems="center" sx={{ position: "relative", pt: "calc(20px + env(safe-area-inset-top))", gap: 1 }}>
        <Stack
          direction="row"
          alignItems="center"
          spacing={1}
          sx={{
            px: 1.75,
            py: 0.75,
            borderRadius: 999,
            bgcolor: "rgba(255,255,255,.08)",
            border: "1px solid rgba(255,255,255,.08)",
            backdropFilter: "blur(10px)",
          }}
        >
          <Box sx={{ width: 7, height: 7, borderRadius: "50%", bgcolor: p.c1, boxShadow: `0 0 10px ${p.c1}`, transition: fade }} />
          <Typography sx={{ fontSize: 13, fontWeight: 500, color: "rgba(255,255,255,.85)" }}>{live && phase !== "idle" ? `Live · ${PILL[phase]}` : PILL[phase]}</Typography>
        </Stack>
        {useNotes && (
          <Typography sx={{ fontSize: 11, color: "rgba(255,255,255,.45)", letterSpacing: 0.3 }}>
            Answering from your notes
          </Typography>
        )}
      </Stack>

      {/* the sphere */}
      <Stack alignItems="center" justifyContent="center" sx={{ position: "relative", flex: 1, minHeight: 0 }}>
        <ButtonBase
          onClick={onOrb}
          aria-label="orb"
          disableRipple
          sx={{
            position: "relative",
            width: "min(60vw, 240px)",
            aspectRatio: "1 / 1",
            borderRadius: "50%",
            overflow: "hidden",
            background: `linear-gradient(135deg, ${p.c3}, ${p.c2})`,
            boxShadow: `0 0 80px -10px ${p.c1}, 0 0 140px -30px ${p.c2}`,
            transform: `scale(${sp.scale})`,
            transition: `${fade}, transform .6s ease`,
            animation: `vsBreathe ${sp.breathe}s ease-in-out infinite`,
            "@keyframes vsBreathe": {
              "0%, 100%": { filter: "brightness(.95) saturate(1)" },
              "50%": { filter: "brightness(1.12) saturate(1.15)" },
            },
          }}
        >
          {/* colours flowing inside the sphere */}
          {[
            { c: p.c1, size: "75%", top: "-5%", left: "-5%", path: "vsFlowA" },
            { c: p.c2, size: "75%", top: "35%", left: "35%", path: "vsFlowB" },
            { c: p.c3, size: "55%", top: "30%", left: "25%", path: "vsFlowC" },
            { c: p.c1, size: "60%", top: "-15%", left: "60%", path: "vsFlowB" },
          ].map((b, i) => (
            <Box
              key={i}
              sx={{
                position: "absolute",
                width: b.size,
                height: b.size,
                top: b.top,
                left: b.left,
                borderRadius: "50%",
                bgcolor: b.c,
                filter: "blur(28px)",
                mixBlendMode: "screen",
                opacity: i === 3 ? 0.8 : 1,
                transition: fade,
                animation: `${b.path} ${sp.flow * (1 + i * 0.25)}s ease-in-out infinite alternate`,
                "@keyframes vsFlowA": { to: { transform: "translate(30%, 25%)" } },
                "@keyframes vsFlowB": { to: { transform: "translate(-35%, -20%)" } },
                "@keyframes vsFlowC": { to: { transform: "translate(20%, -30%) scale(1.2)" } },
              }}
            />
          ))}
          {/* glossy highlight + soft edge → a sphere, not a flat disc */}
          <Box
            sx={{
              position: "absolute",
              inset: 0,
              borderRadius: "50%",
              background:
                "radial-gradient(circle at 35% 25%, rgba(255,255,255,.45), transparent 40%), radial-gradient(circle at 50% 50%, transparent 65%, rgba(0,0,0,.22) 100%)",
              pointerEvents: "none",
            }}
          />
        </ButtonBase>
      </Stack>

      {/* captions */}
      <Box sx={{ position: "relative", px: 4, minHeight: 150, textAlign: "center" }}>
        {who && (
          <Typography
            sx={{ fontSize: 12, fontWeight: 600, letterSpacing: 1.4, textTransform: "uppercase", color: p.c1, mb: 1.25, transition: "color 1s" }}
          >
            {who}
          </Typography>
        )}
        {phase === "listening" && (
          <Typography sx={captionSx}>{heard || <Box component="span" sx={{ color: "rgba(255,255,255,.4)" }}>{talking ? "I'm hearing you…" : "Go ahead, I'm listening…"}</Box>}</Typography>
        )}
        {phase === "speaking" && (
          <Typography key={aiCaption} sx={{ ...captionSx, animation: "vsIn .35s ease-out", "@keyframes vsIn": { from: { opacity: 0, transform: "translateY(6px)" } } }}>
            {prevCaption && <Box component="span" sx={{ color: "rgba(255,255,255,.38)" }}>{prevCaption} </Box>}
            {aiCaption}
          </Typography>
        )}
        {phase === "thinking" && (
          <Box>
            {/* what it heard (from the server) — so you know it understood you */}
            {heard && <Typography sx={{ ...captionSx, color: "rgba(255,255,255,.6)", mb: 1.5 }}>“{heard}”</Typography>}
            <Typography sx={{ fontSize: 16, color: "rgba(255,255,255,.45)" }}>
              {!heard ? "Catching that…" : useNotes ? "Looking through your notes…" : "Thinking…"}
            </Typography>
          </Box>
        )}
        {phase === "idle" && (
          <Box>
            <Typography sx={{ fontSize: 16, color: "rgba(255,255,255,.45)" }}>{note || "Tap the sphere or the mic to talk"}</Typography>
          </Box>
        )}
      </Box>

      {/* a one-tap offer — same as saying "yes" */}
      {offer && phase !== "thinking" && (
        <Box sx={{ display: "flex", justifyContent: "center", position: "relative", px: 2, pb: 1.5 }}>
          <Button
            onClick={() => {
              stopSpeaking();
              offer.onClick();
            }}
            startIcon={<TravelExploreIcon />}
            sx={{
              color: "#fff",
              textTransform: "none",
              borderRadius: 6,
              px: 2.25,
              bgcolor: "rgba(255,255,255,.10)",
              border: "1px solid rgba(255,255,255,.16)",
              backdropFilter: "blur(10px)",
              "&:hover": { bgcolor: "rgba(255,255,255,.18)" },
            }}
          >
            {offer.label}
          </Button>
        </Box>
      )}

      {children}

      {/* controls */}
      <Stack direction="row" justifyContent="center" spacing={3.5} sx={{ position: "relative", pt: 1, pb: "calc(40px + env(safe-area-inset-bottom))" }}>
        <IconButton aria-label={phase === "listening" ? "pause listening" : "talk"} onClick={onMic} sx={glass}>
          {phase === "listening" ? <MicIcon /> : <MicOffIcon sx={{ opacity: phase === "idle" ? 1 : 0.6 }} />}
        </IconButton>
        <IconButton
          aria-label="end voice chat"
          onClick={onExit}
          sx={{ ...glass, color: "#ff6b61", bgcolor: "rgba(255,69,58,.18)", borderColor: "rgba(255,69,58,.35)", "&:hover": { bgcolor: "rgba(255,69,58,.28)" } }}
        >
          <CloseIcon />
        </IconButton>
      </Stack>
    </Dialog>
  );
}

const captionSx = {
  fontSize: { xs: 22, sm: 24 },
  fontWeight: 500,
  lineHeight: 1.45,
  letterSpacing: -0.2,
  color: "rgba(255,255,255,.94)",
  display: "-webkit-box",
  WebkitLineClamp: 4,
  WebkitBoxOrient: "vertical",
  overflow: "hidden",
} as const;
