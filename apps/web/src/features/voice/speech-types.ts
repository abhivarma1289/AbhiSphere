/**
 * Minimal types for the browser's Web Speech API (recognition side).
 * TypeScript's built-in DOM types don't include it, so we describe
 * just the parts we use.
 */

export interface SpeechRecognitionAlternative {
  transcript: string; // the recognized words
  confidence: number; // 0..1
}

export interface SpeechRecognitionResult {
  readonly isFinal: boolean; // false = still guessing (interim), true = settled
  readonly length: number;
  [index: number]: SpeechRecognitionAlternative; // [0] = best guess
}

export interface SpeechRecognitionResultList {
  readonly length: number;
  [index: number]: SpeechRecognitionResult;
}

export interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number; // first result that CHANGED in this event
  readonly results: SpeechRecognitionResultList; // ALL results so far
}

export interface SpeechRecognitionErrorEvent extends Event {
  readonly error: string; // 'not-allowed' | 'no-speech' | 'network' | 'aborted' | ...
}

export interface SpeechRecognition extends EventTarget {
  lang: string; // e.g. 'en-IN', 'te-IN', 'hi-IN'
  continuous: boolean; // keep listening after a pause?
  interimResults: boolean; // send guesses while you're still speaking?
  start(): void;
  stop(): void; // stop and deliver the final result
  abort(): void; // stop and throw away what's pending
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  onaudiostart: (() => void) | null; // the mic is REALLY recording now
  onspeechstart: (() => void) | null; // it detected someone talking
  onspeechend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognition;

/** Chrome/Edge/Safari expose it with a `webkit` prefix. Firefox: not supported. */
export function getSpeechRecognition(): SpeechRecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
