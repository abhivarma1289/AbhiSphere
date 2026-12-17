/** 🎙️ "open live voice over the current screen" — the wake word (or anything) calls this; GlobalVoice listens. */
type Launch = { fromWakeWord?: boolean };
const subs = new Set<(o: Launch) => void>();

/** from a button tap: opens right away · from the wake word: waits a moment for the mic to be free */
export function launchLiveVoice(o: Launch = {}) {
  subs.forEach((f) => f(o));
}

export function onLaunchLiveVoice(f: (o: Launch) => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
