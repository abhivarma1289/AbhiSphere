import { useEffect, useState } from "react";
import { Box, useTheme } from "@mui/material";

/**
 * Ambient background (inspired by modern AI apps): a soft blue gradient glow rising from the
 * bottom of the screen (light: blue → white · dark: deep blue → black).
 * It PULSES while the AI is working — any page can switch that on with setAmbientBusy().
 */
let busy = false;
const listeners = new Set<(b: boolean) => void>();

// eslint-disable-next-line react-refresh/only-export-components
export function setAmbientBusy(value: boolean) {
  if (busy === value) return;
  busy = value;
  listeners.forEach((l) => l(value));
}

export default function AmbientBackground() {
  const theme = useTheme();
  const dark = theme.palette.mode === "dark";
  const [isBusy, setBusy] = useState(busy);

  useEffect(() => {
    listeners.add(setBusy);
    return () => {
      listeners.delete(setBusy);
    };
  }, []);

  const { glow1, glow2 } = theme.palette.brand;
  const glow = dark
    ? `radial-gradient(120% 60% at 50% 110%, rgba(${glow1},.50) 0%, rgba(${glow2},.22) 38%, transparent 70%)`
    : `radial-gradient(120% 60% at 50% 110%, rgba(${glow1},.28) 0%, rgba(${glow2},.14) 40%, transparent 72%)`;
  const topWash = dark
    ? `radial-gradient(80% 35% at 15% -5%, rgba(${glow1},.12), transparent 70%)`
    : `radial-gradient(80% 35% at 15% -5%, rgba(${glow1},.10), transparent 70%)`;

  return (
    <Box
      aria-hidden
      sx={{
        position: "fixed",
        inset: 0,
        zIndex: 0,
        pointerEvents: "none",
        background: `${topWash}, ${glow}`,
        transition: "opacity .8s ease",
        animation: isBusy
          ? "ambientPulse 1.6s ease-in-out infinite" // AI working → visible pulse
          : "ambientDrift 9s ease-in-out infinite", // idle → barely-there breathing
        "@keyframes ambientPulse": {
          "0%, 100%": { opacity: 0.75, transform: "scaleY(1)" },
          "50%": { opacity: 1, transform: "scaleY(1.12)" },
        },
        "@keyframes ambientDrift": {
          "0%, 100%": { opacity: 0.85 },
          "50%": { opacity: 1 },
        },
        transformOrigin: "50% 100%",
      }}
    />
  );
}
