import { useEffect, useState } from "react";

/**
 * 🎞️ Animations: "full" (always animate) · "system" (follow the phone's "Remove animations") · "off".
 * The result is written to <html data-motion="full|reduced">, and EVERY animation in the app
 * (CSS + components) checks that one attribute — so this one switch controls them all.
 */
export type MotionPref = "full" | "system" | "off";
const KEY = "aura.motion";
const listeners = new Set<() => void>();

export function getMotionPref(): MotionPref {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "full" || v === "system" || v === "off") return v;
  } catch {
    /* storage blocked */
  }
  return "full"; // the app is designed around motion — choose "Follow phone" or "Off" in Profile
}

function systemWantsLess(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

export function applyMotion() {
  const pref = getMotionPref();
  const reduced = pref === "off" || (pref === "system" && systemWantsLess());
  document.documentElement.dataset.motion = reduced ? "reduced" : "full";
}

export function setMotionPref(pref: MotionPref) {
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    /* fine for this visit */
  }
  applyMotion();
  listeners.forEach((l) => l());
}

/** run once at startup: apply now + follow the phone setting if it changes */
export function initMotion() {
  applyMotion();
  window.matchMedia?.("(prefers-reduced-motion: reduce)").addEventListener("change", applyMotion);
}

export function useMotionPref() {
  const [pref, setPref] = useState(getMotionPref);
  useEffect(() => {
    const update = () => setPref(getMotionPref());
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);
  return [pref, setMotionPref] as const;
}

/** Does the phone itself ask for less motion? (shown as a hint in Profile) */
export const phoneReducesMotion = () => typeof window !== "undefined" && systemWantsLess();
