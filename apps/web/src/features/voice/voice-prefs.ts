import { useEffect, useState } from "react";

/**
 * How the assistant SOUNDS — remembered on this device.
 *   voiceName: a specific device voice ("" = best automatic pick for the language)
 *   tone:      pitch — "deeper" (male-ish) · "natural" · "brighter" (female-ish)
 *   rate:      speaking speed
 *   sounds:    soft chimes for listening / sending (on by default)
 */
export type Tone = "deeper" | "natural" | "brighter";
/** assistantName: what you call the assistant — "Hey Aura" (your own name for it if you like) */
/** liveVolume: live voice loudness (1 = normal, up to 3× boost) · headphones: no echo cancelling → normal media volume */
export type VoicePrefs = { voiceName: string; tone: Tone; rate: number; sounds: boolean; assistantName: string; liveVolume: number; headphones: boolean; wakeWord: boolean };

const KEY = "aura.voicePrefs";
const DEFAULTS: VoicePrefs = { voiceName: "", tone: "natural", rate: 1, sounds: true, assistantName: "Aura", liveVolume: 1.6, headphones: false, wakeWord: false };
const listeners = new Set<() => void>();

export const TONE_PITCH: Record<Tone, number> = { deeper: 0.8, natural: 1, brighter: 1.25 };

export function getVoicePrefs(): VoicePrefs {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<VoicePrefs>) };
  } catch {
    return DEFAULTS;
  }
}

export function setVoicePrefs(patch: Partial<VoicePrefs>) {
  const next = { ...getVoicePrefs(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* not saved — fine for this visit */
  }
  listeners.forEach((l) => l());
}

export function useVoicePrefs() {
  const [prefs, setPrefs] = useState(getVoicePrefs);
  useEffect(() => {
    const update = () => setPrefs(getVoicePrefs());
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);
  return [prefs, setVoicePrefs] as const;
}

/** Browsers don't say male/female — guess from well-known voice names (or show nothing). */
export function genderHint(name: string): "female" | "male" | null {
  const n = name.toLowerCase();
  if (/female|woman|zira|samantha|susan|karen|moira|tessa|veena|heera|kalpana|lekha|neerja|swara|aditi|raveena|priya|sangeeta/.test(n)) return "female";
  if (/\bmale\b|\bman\b|david|mark|daniel|alex|fred|rishi|hemant|prabhat|madhur|ravi|aaron|arthur|gordon/.test(n)) return "male";
  return null;
}
