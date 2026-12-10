import { langForText, splitIntoSentences, toSpeakableText } from "./speakable-text";
import { getVoicePrefs, TONE_PITCH } from "./voice-prefs";

/**
 * The app's ONE voice (device text-to-speech).
 * Whoever speaks last "owns" it; starting new speech stops the old one.
 * 🔊 buttons and Voice mode both use this, so they never talk over each other.
 */
let currentOwner: string | null = null;
const listeners = new Set<() => void>();

function setOwner(id: string | null) {
  currentOwner = id;
  listeners.forEach((l) => l());
}

export const speechSupported = typeof window !== "undefined" && "speechSynthesis" in window;

export function getSpeakingOwner(): string | null {
  return currentOwner;
}

/** Re-render when the speaker changes. Returns an unsubscribe function. */
export function subscribeSpeaker(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** All voices the device has (Chrome loads them lazily). */
export function deviceVoices(): SpeechSynthesisVoice[] {
  return speechSupported ? window.speechSynthesis.getVoices() : [];
}

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const voices = deviceVoices();
  const prefix = lang.split("-")[0];
  // 1) the voice you chose in Profile — if it speaks this language
  const chosen = getVoicePrefs().voiceName;
  const mine = chosen && voices.find((v) => v.name === chosen && v.lang.replace("_", "-").startsWith(prefix));
  if (mine) return mine;
  // 2) otherwise the best automatic pick
  return (
    voices.find((v) => v.lang.replace("_", "-") === lang && /google/i.test(v.name)) ?? // best on Android/Chrome
    voices.find((v) => v.lang.replace("_", "-") === lang) ??
    voices.find((v) => v.lang.startsWith(prefix))
  );
}

/**
 * Read `text` aloud. The voice follows the text's script; Latin text uses `preferredLang`.
 * `onEnd` runs only when it finishes NATURALLY (not when stopped or replaced).
 */
export function speakText(
  text: string,
  preferredLang: string,
  {
    id,
    onEnd,
    onSentence,
  }: {
    id: string;
    onEnd?: () => void;
    /** called as each sentence STARTS being spoken (live captions) */
    onSentence?: (sentence: string) => void;
  },
) {
  if (!speechSupported) return;
  const synth = window.speechSynthesis;
  setOwner(null);
  synth.cancel();

  const sentences = splitIntoSentences(toSpeakableText(text));
  if (sentences.length === 0) {
    onEnd?.();
    return;
  }
  const lang = langForText(text, preferredLang);
  const voice = pickVoice(lang);
  const { tone, rate } = getVoicePrefs(); // Profile → Voice
  setOwner(id);

  sentences.forEach((sentence, i) => {
    const u = new SpeechSynthesisUtterance(sentence); // one per sentence: Chrome cuts long ones off
    u.lang = lang;
    if (voice) u.voice = voice;
    u.pitch = TONE_PITCH[tone];
    u.rate = rate;
    if (onSentence) u.onstart = () => currentOwner === id && onSentence(sentence);
    if (i === sentences.length - 1) {
      u.onend = () => {
        if (currentOwner !== id) return; // stopped or replaced → not a natural end
        setOwner(null);
        onEnd?.();
      };
    }
    u.onerror = (e) => {
      if (e.error !== "interrupted" && e.error !== "canceled" && currentOwner === id) setOwner(null);
    };
    synth.speak(u);
  });
}

export function stopSpeaking() {
  if (!speechSupported) return;
  setOwner(null); // first, so late "end" events from the cancelled queue are ignored
  window.speechSynthesis.cancel();
}
