/** 🎙️ "open live voice over the current screen" — the wake word (or anything) calls this; GlobalVoice listens. */
const subs = new Set<() => void>();

export function launchLiveVoice() {
  subs.forEach((f) => f());
}

export function onLaunchLiveVoice(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
