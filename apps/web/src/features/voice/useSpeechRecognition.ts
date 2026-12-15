import { useRef, useState } from "react";
import { getSpeechRecognition, type SpeechRecognition } from "./speech-types";

/**
 * React hook: talk → text.
 *   const { supported, listening, interim, error, start, stop } = useSpeechRecognition(onFinalText);
 * `onFinalText` is called with each SETTLED sentence, so the page can append it to the text box.
 */
export function useSpeechRecognition(onFinalText: (text: string) => void, onEnd?: () => void) {
  const Recognition = getSpeechRecognition();
  const supported = Recognition !== null;

  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState(""); // live "still guessing" text
  const [error, setError] = useState("");
  const recRef = useRef<SpeechRecognition | null>(null);
  const interimRef = useRef(""); // words heard but not "settled" yet
  // 🔍 what the mic did in the last turn — shown when it "didn't catch that" (so we can see WHY)
  const traceRef = useRef<string[]>([]);
  const [trace, setTrace] = useState("");
  const note = (step: string) => traceRef.current.push(step);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // always call the LATEST callbacks (the page re-renders while we listen)
  const onFinalRef = useRef(onFinalText);
  const onEndRef = useRef(onEnd);
  onFinalRef.current = onFinalText;
  onEndRef.current = onEnd;

  /**
   * `continuous: false` = stop by itself when you pause (the BROWSER decides — rough on Android:
   * a single short word like "hi" often counts as noise).
   * `endAfterSilenceMs` = WE decide instead: keep listening, and stop once your words have paused
   * that long (or after `noSpeechMs` with no words at all). Voice mode uses this.
   * Default = keep listening until stop() (dictating into a text box).
   */
  function start(
    lang: string,
    {
      continuous = true,
      onReady,
      endAfterSilenceMs,
      noSpeechMs = 8000,
    }: { continuous?: boolean; onReady?: () => void; endAfterSilenceMs?: number; noSpeechMs?: number } = {},
  ) {
    if (!Recognition) return;
    setError("");

    const rec = new Recognition();
    rec.lang = lang;
    rec.continuous = continuous;
    rec.interimResults = true;
    interimRef.current = "";
    traceRef.current = [`start ${lang}`];
    setTrace("");
    // the mic takes a moment to really start (esp. Android) → tell the page WHEN to speak
    // our own "you finished talking" timer (restarted on every word)
    const stopIn = (ms: number) => {
      clearTimeout(timerRef.current);
      note("end");
      setTrace(traceRef.current.join(" → "));
      timerRef.current = setTimeout(() => rec.stop(), ms);
    };
    rec.onspeechstart = () => note("speech");
    rec.onspeechend = () => note("speech-end");
    rec.onaudiostart = () => {
      note("mic-on");
      onReady?.();
      if (endAfterSilenceMs) stopIn(noSpeechMs); // nobody talks → end after a while
    };

    rec.onresult = (event) => {
      if (endAfterSilenceMs) stopIn(endAfterSilenceMs); // words arrived → wait for the pause
      let interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0].transcript;
        note(`${result.isFinal ? "final" : "guess"}:"${text.trim().slice(0, 20)}"`);
        if (result.isFinal) {
          interimRef.current = "";
          onFinalRef.current(text);
        } else {
          interimText += text;
        }
      }
      interimRef.current = interimText;
      setInterim(interimText);
    };

    rec.onerror = (event) => {
      note(`error:${event.error}`);
      if (event.error === "not-allowed") {
        setError("Microphone permission denied.");
      } else if (event.error === "no-speech") {
        setError("No speech heard. Try again.");
      } else {
        setError(`Speech error: ${event.error}`);
      }
    };

    rec.onend = () => {
      clearTimeout(timerRef.current);
      // one quick word ("yes", "hi") sometimes never gets "settled" → keep it anyway
      const leftover = interimRef.current.trim();
      interimRef.current = "";
      if (leftover) onFinalRef.current(leftover);
      setListening(false);
      setInterim("");
      onEndRef.current?.();
    };

    recRef.current = rec;
    rec.start();
    setListening(true);
  }

  function stop() {
    recRef.current?.stop(); // delivers the last final result, then onend fires
  }

  return { supported, listening, interim, error, trace, start, stop };
}
