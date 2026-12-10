import { createTheme, alpha } from "@mui/material";
import type { Theme } from "@mui/material";

/**
 * AbhiSphere design system (inspired by modern AI apps, not a copy):
 * soft "surfaces" instead of borders, pill shapes, calm grey text,
 * and ONE signature gradient used only for special things (logo, greeting, avatar).
 *
 * A theme = MODE (light / dark) × ACCENT (Sphere, Ocean, Forest, Sunset, Lavender, Rose).
 */
export type ThemeMode = "light" | "dark";
export type Accent = "sphere" | "ocean" | "forest" | "sunset" | "lavender" | "rose";

// ── our extra colour tokens, available as theme.palette.surface / theme.palette.brand ──
declare module "@mui/material/styles" {
  interface Palette {
    surface: { main: string; high: string; container: string; onContainer: string };
    brand: { gradient: string; glow1: string; glow2: string };
  }
  interface PaletteOptions {
    surface?: { main: string; high: string; container: string; onContainer: string };
    brand?: { gradient: string; glow1: string; glow2: string };
  }
}

type ModeTokens = { surface: string; surfaceHigh: string; container: string; onContainer: string; primary: string };
type AccentDef = { label: string; gradient: string; glow1: string; glow2: string; light: ModeTokens; dark: ModeTokens };

/** Each accent tints the surfaces, the active pills and the glow — text stays neutral and readable. */
export const ACCENTS: Record<Accent, AccentDef> = {
  sphere: {
    label: "Sphere",
    gradient: "linear-gradient(90deg, #4f7bff 0%, #8b5cf6 50%, #f472b6 100%)",
    glow1: "79,123,255",
    glow2: "139,92,246",
    light: { surface: "#f0f4f9", surfaceHigh: "#e6ecf5", container: "#d3e3fd", onContainer: "#041e49", primary: "#0b57d0" },
    dark: { surface: "#1e1f20", surfaceHigh: "#282a2c", container: "#004a77", onContainer: "#c2e7ff", primary: "#a8c7fa" },
  },
  ocean: {
    label: "Ocean",
    gradient: "linear-gradient(90deg, #06b6d4 0%, #3b82f6 55%, #6366f1 100%)",
    glow1: "6,182,212",
    glow2: "59,130,246",
    light: { surface: "#eef6f7", surfaceHigh: "#e0eef0", container: "#b8ecf0", onContainer: "#002022", primary: "#006a6f" },
    dark: { surface: "#1a2122", surfaceHigh: "#243031", container: "#00474b", onContainer: "#9cf1f5", primary: "#6fd6dc" },
  },
  forest: {
    label: "Forest",
    gradient: "linear-gradient(90deg, #22c55e 0%, #14b8a6 55%, #0ea5e9 100%)",
    glow1: "34,197,94",
    glow2: "20,184,166",
    light: { surface: "#f0f5ef", surfaceHigh: "#e2ede0", container: "#c3eecb", onContainer: "#00210d", primary: "#1b6d3b" },
    dark: { surface: "#1b211c", surfaceHigh: "#252e26", container: "#075226", onContainer: "#a6f3b9", primary: "#8bd89f" },
  },
  sunset: {
    label: "Sunset",
    gradient: "linear-gradient(90deg, #f97316 0%, #ef4444 50%, #ec4899 100%)",
    glow1: "249,115,22",
    glow2: "236,72,153",
    light: { surface: "#fbf1ee", surfaceHigh: "#f5e4de", container: "#ffdbcf", onContainer: "#370e00", primary: "#a3401b" },
    dark: { surface: "#241c1a", surfaceHigh: "#302523", container: "#7c2e0b", onContainer: "#ffdbcf", primary: "#ffb59c" },
  },
  lavender: {
    label: "Lavender",
    gradient: "linear-gradient(90deg, #8b5cf6 0%, #d946ef 55%, #f472b6 100%)",
    glow1: "139,92,246",
    glow2: "217,70,239",
    light: { surface: "#f5f1fa", surfaceHigh: "#ebe3f5", container: "#eaddff", onContainer: "#21005d", primary: "#6750a4" },
    dark: { surface: "#1f1c24", surfaceHigh: "#2a2630", container: "#4f378b", onContainer: "#eaddff", primary: "#d0bcff" },
  },
  rose: {
    label: "Rose",
    gradient: "linear-gradient(90deg, #f43f5e 0%, #ec4899 50%, #a855f7 100%)",
    glow1: "244,63,94",
    glow2: "236,72,153",
    light: { surface: "#fbf0f3", surfaceHigh: "#f5e2e8", container: "#ffd9e2", onContainer: "#3e001d", primary: "#b0265f" },
    dark: { surface: "#241b1e", surfaceHigh: "#302428", container: "#8e0f47", onContainer: "#ffd9e2", primary: "#ffb1c8" },
  },
};

/** Neutral parts that don't change with the accent. */
const BASE = {
  light: { bg: "#ffffff", text: "#1f1f1f", textSecondary: "#5f6368", divider: "#e3e3e3" },
  dark: { bg: "#131314", text: "#e3e3e3", textSecondary: "#9aa0a6", divider: "#2d2f31" },
} as const;

const FONT = ['"Inter Variable"', "Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"].join(",");

export function buildTheme(mode: ThemeMode, accent: Accent = "sphere"): Theme {
  const a = ACCENTS[accent] ?? ACCENTS.sphere;
  const t = { ...BASE[mode], ...a[mode] };

  return createTheme({
    palette: {
      mode,
      primary: { main: t.primary },
      secondary: { main: `rgb(${a.glow2})` },
      background: { default: t.bg, paper: t.bg },
      text: { primary: t.text, secondary: t.textSecondary },
      divider: t.divider,
      surface: { main: t.surface, high: t.surfaceHigh, container: t.container, onContainer: t.onContainer },
      brand: { gradient: a.gradient, glow1: a.glow1, glow2: a.glow2 },
    },
    // base unit for sx `borderRadius: n` → n × 4px (2 = 8px, 4 = 16px, 5 = 20px)
    shape: { borderRadius: 4 },
    typography: {
      fontFamily: FONT,
      h4: { fontWeight: 600, letterSpacing: "-0.02em" },
      h5: { fontWeight: 600, letterSpacing: "-0.01em" },
      h6: { fontWeight: 600, letterSpacing: "-0.01em" },
      subtitle1: { fontWeight: 500 },
      button: { textTransform: "none", fontWeight: 600 },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: { body: { backgroundColor: t.bg, WebkitFontSmoothing: "antialiased" } },
      },
      MuiPaper: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: { backgroundImage: "none" },
          // "outlined" boxes become soft surfaces — no borders anywhere
          outlined: { backgroundColor: t.surface, border: "none", borderRadius: 20 },
        },
      },
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: { root: { backgroundColor: t.surface, border: "none", borderRadius: 20 } },
      },
      MuiCardActionArea: {
        styleOverrides: { root: { borderRadius: 20 } },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { borderRadius: 999, paddingInline: 18 }, // pills
          outlined: { borderColor: t.divider },
        },
      },
      MuiIconButton: {
        styleOverrides: { root: { borderRadius: 999 } },
      },
      MuiFab: {
        styleOverrides: {
          root: {
            borderRadius: 18, // Material 3 rounded square
            backgroundColor: t.container,
            color: t.onContainer,
            boxShadow: "0 4px 14px rgba(0,0,0,.18)",
            "&:hover": { backgroundColor: alpha(t.container, 0.85) },
          },
        },
      },
      MuiSpeedDial: {
        styleOverrides: {
          fab: {
            borderRadius: 18,
            backgroundColor: t.container,
            color: t.onContainer,
            "&:hover": { backgroundColor: alpha(t.container, 0.85) },
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          // inputs = filled soft surface, no outline until focused
          root: {
            backgroundColor: t.surface,
            borderRadius: 16,
            "& .MuiOutlinedInput-notchedOutline": { borderColor: "transparent" },
            "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: "transparent" },
            "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: alpha(t.primary, 0.6), borderWidth: 1 },
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: { borderRadius: 10, fontWeight: 500 },
          outlined: { borderColor: t.divider },
          filledPrimary: { backgroundColor: t.container, color: t.onContainer },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: { borderRadius: 28, backgroundColor: t.bg },
          paperFullScreen: { borderRadius: 0 },
        },
      },
      MuiAlert: { styleOverrides: { root: { borderRadius: 14 } } },
      MuiSnackbarContent: { styleOverrides: { root: { borderRadius: 12 } } },
      MuiLinearProgress: { styleOverrides: { root: { borderRadius: 4 } } },
      MuiMenu: { styleOverrides: { paper: { borderRadius: 16, backgroundColor: t.surface } } },
      MuiTooltip: { styleOverrides: { tooltip: { borderRadius: 8 } } },
      MuiAppBar: {
        styleOverrides: { root: { backgroundColor: t.bg, color: t.text, backgroundImage: "none" } },
      },
      MuiDrawer: {
        styleOverrides: { paper: { backgroundColor: t.surface, borderRight: "none" } },
      },
    },
  });
}
