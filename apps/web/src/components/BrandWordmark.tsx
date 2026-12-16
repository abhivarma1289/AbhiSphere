import { Box, useTheme, type SxProps, type Theme } from "@mui/material";

/**
 * The AuraOrbit wordmark — it borrows the logo's two special shapes:
 *   Λ  the open "A" (no crossbar — in the logo the orbit ring IS its crossbar)
 *   ◌• the "O" is a thin orbit ring with the violet moon on it
 * "Aura" bold & solid (the sphere) · "Orbit" light & airy (the ring).
 * One component → the name looks the same everywhere.
 */
export default function BrandWordmark({ size = 20, sx }: { size?: number; sx?: SxProps<Theme> }) {
  const theme = useTheme();
  const moon = theme.palette.mode === "dark" ? "#a78bfa" : "#8b5cf6";

  // the open Λ — same height as a capital letter, stroke as thick as the bold text
  const aH = size * 0.73;
  const aW = size * 0.66;
  const aSW = size * 0.125;
  // the orbit O — a thin ring + moon
  const oD = size * 0.74;
  const oSW = size * 0.06;
  const oR = oD / 2 - oSW / 2 - size * 0.02;

  return (
    <Box
      component="span"
      role="img"
      aria-label="AuraOrbit"
      sx={{ display: "inline-flex", alignItems: "baseline", fontSize: size, lineHeight: 1, letterSpacing: "-0.02em", whiteSpace: "nowrap", ...sx }}
    >
      <svg width={aW} height={aH} viewBox={`0 0 ${aW} ${aH}`} aria-hidden style={{ marginRight: size * 0.01, color: theme.palette.text.primary }}>
        <path
          d={`M${aSW / 2} ${aH - aSW / 2} L${aW / 2} ${aSW / 2} L${aW - aSW / 2} ${aH - aSW / 2}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={aSW}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <Box component="span" aria-hidden sx={{ fontWeight: 800, color: "text.primary" }}>
        ura
      </Box>
      <svg width={oD} height={oD} viewBox={`0 0 ${oD} ${oD}`} aria-hidden style={{ margin: `0 ${size * 0.015}px`, color: theme.palette.text.secondary }}>
        <circle cx={oD / 2} cy={oD / 2} r={oR} fill="none" stroke="currentColor" strokeWidth={oSW} />
        <circle cx={oD / 2 + oR * 0.71} cy={oD / 2 - oR * 0.71} r={size * 0.085} fill={moon} />
      </svg>
      <Box component="span" aria-hidden sx={{ fontWeight: 300, color: "text.secondary" }}>
        rbit
      </Box>
    </Box>
  );
}
