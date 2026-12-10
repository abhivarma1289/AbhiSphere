import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { PropsWithChildren } from "react";
import { ThemeProvider as MUIThemeProvider, CssBaseline } from "@mui/material";
import "@fontsource-variable/inter/index.css"; // self-hosted font — no external request, works offline
import { buildTheme } from "./themes";
import type { Accent, ThemeMode } from "./themes";
import { ACCENTS } from "./themes";

/** What the user picked: a fixed mode, or "system" = follow the phone/computer. */
export type ThemePreference = ThemeMode | "system";

type ThemeContextType = {
  preference: ThemePreference;
  mode: ThemeMode; // what's actually shown
  setPreference: (p: ThemePreference) => void;
  accent: Accent;
  setAccent: (a: Accent) => void;
};

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);
const STORAGE_KEY = "abhisphere.theme";
const ACCENT_KEY = "abhisphere.accent";

function readAccent(): Accent {
  try {
    const saved = localStorage.getItem(ACCENT_KEY);
    if (saved && saved in ACCENTS) return saved as Accent;
  } catch {
    /* storage blocked */
  }
  return "sphere";
}
const PREFS: ThemePreference[] = ["light", "dark", "system"];

function systemMode(): ThemeMode {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function readStored(): ThemePreference {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && (PREFS as string[]).includes(saved)) return saved as ThemePreference;
    if (saved) return saved === "dark" ? "dark" : "light"; // old themes (ocean, plum…) → light
  } catch {
    /* storage blocked */
  }
  return "system";
}

export function AppThemeProvider({ children }: PropsWithChildren) {
  const [preference, setPreferenceState] = useState<ThemePreference>(readStored);
  const [system, setSystem] = useState<ThemeMode>(systemMode);
  const [accent, setAccentState] = useState<Accent>(readAccent);

  function setAccent(a: Accent) {
    setAccentState(a);
    try {
      localStorage.setItem(ACCENT_KEY, a);
    } catch {
      /* fine */
    }
  }

  // "Auto": follow the device when it switches between light and dark
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const onChange = () => setSystem(mq.matches ? "dark" : "light");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const mode: ThemeMode = preference === "system" ? system : preference;

  useEffect(() => {
    // phone status-bar / browser bar colour matches the page
    let meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    meta.content = mode === "dark" ? "#131314" : "#ffffff";
  }, [mode]);

  function setPreference(p: ThemePreference) {
    setPreferenceState(p);
    try {
      localStorage.setItem(STORAGE_KEY, p);
    } catch {
      /* not saved — fine for this visit */
    }
  }

  const theme = useMemo(() => buildTheme(mode, accent), [mode, accent]);
  const value = useMemo(() => ({ preference, mode, setPreference, accent, setAccent }), [preference, mode, accent]);

  return (
    <ThemeContext.Provider value={value}>
      <MUIThemeProvider theme={theme}>
        <CssBaseline />
        {children}
      </MUIThemeProvider>
    </ThemeContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAppTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useAppTheme must be used inside <AppThemeProvider>");
  return ctx;
}
