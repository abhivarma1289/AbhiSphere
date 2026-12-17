/**
 * 🎙️ "Is the mic already in use by a voice chat?" — shared, so the wake word steps aside
 * (only one thing can listen at a time on a phone).
 */
const busy = new Set<string>();
const subs = new Set<() => void>();

export function setVoiceBusy(who: string, on: boolean) {
  const had = busy.has(who);
  if (on) busy.add(who);
  else busy.delete(who);
  if (had !== on) subs.forEach((f) => f());
}

export const isVoiceBusy = () => busy.size > 0;

export function onVoiceBusy(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
