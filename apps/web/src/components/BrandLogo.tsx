import { useId } from "react";
import { useTheme } from "@mui/material";

type Props = {
  size?: number;
  /**
   * "mono" = follows the theme (light mode: black planet · dark mode: white planet) — for inside the app.
   * "icon" = the app icon: white planet on a black rounded square.
   */
  variant?: "mono" | "icon";
};

/**
 * AuraOrbit logo — a small planet: sphere + tilted orbit ring + a violet moon.
 * The "A" is an open Λ: the ORBIT RING crosses it, so the planet completes the letter.
 */
export default function BrandLogo({ size = 28, variant = "mono" }: Props) {
  const theme = useTheme();
  const id = useId().replace(/:/g, "");
  const onDark = variant === "icon" || theme.palette.mode === "dark";

  // white planet on dark · black planet on light
  const ring = onDark ? "#ffffff" : "#1f1f1f";
  const letter = onDark ? "#111111" : "#ffffff";
  const moon = onDark ? "#a78bfa" : "#8b5cf6";
  const stops = onDark
    ? [
        ["0", "#ffffff"],
        [".45", "#e6e6e6"],
        ["1", "#8f8f8f"],
      ]
    : [
        ["0", "#5a5a5a"],
        [".5", "#1f1f1f"],
        ["1", "#000000"],
      ];

  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="AuraOrbit logo" style={{ flexShrink: 0, display: "block" }}>
      <defs>
        <radialGradient id={`sph${id}`} cx="35%" cy="30%" r="75%">
          {stops.map(([o, c]) => (
            <stop key={o} offset={o} stopColor={c} />
          ))}
        </radialGradient>
      </defs>
      {variant === "icon" && <rect width="100" height="100" rx="24" fill="#000" />}
      <g transform={variant === "icon" ? "translate(12 12) scale(.76)" : undefined}>
        {/* back half of the ring (behind the sphere) */}
        <path d="M12 58 A40 13 -18 0 1 88 42" fill="none" stroke={ring} strokeWidth="4" strokeLinecap="round" opacity=".5" />
        <circle cx="50" cy="50" r="27" fill={`url(#sph${id})`} />
        {/* the open "Λ" — the ring below is its crossbar */}
        <path d="M50 33 L38.5 63 M50 33 L61.5 63" stroke={letter} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        {/* front half of the ring + moon */}
        <path d="M88 42 A40 13 -18 0 1 12 58" fill="none" stroke={ring} strokeWidth="4" strokeLinecap="round" />
        <circle cx="84" cy="57" r="4.5" fill={moon} />
      </g>
    </svg>
  );
}
