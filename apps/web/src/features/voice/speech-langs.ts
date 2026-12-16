import { useState } from "react";

// Languages the user can SPEAK in (BCP-47 codes the browser's speech recognizer understands).
export const SPEECH_LANGS = [
  { value: "en-IN", label: "English (India)" },
  { value: "en-US", label: "English (US)" },
  { value: "te-IN", label: "Telugu" },
  { value: "hi-IN", label: "Hindi" },
  { value: "ta-IN", label: "Tamil" },
];

const STORAGE_KEY = "abhisphere.speechLang";
const DEFAULT_LANG = "en-IN";

function readStored(): string {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v && SPEECH_LANGS.some((l) => l.value === v) ? v : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG; // private mode / storage blocked
  }
}

/** The "I speak" language, remembered on this device and shared by every page with a mic. */
export function useSpeechLang() {
  const [lang, setLangState] = useState(readStored);

  function setLang(value: string) {
    setLangState(value);
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      /* not saved — fine, it still works for this visit */
    }
  }

  return [lang, setLang] as const;
}

export function speechLangLabel(value: string): string {
  return SPEECH_LANGS.find((l) => l.value === value)?.label ?? value;
}
