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
  // always call the LATEST callbacks (the page re-renders while we listen)
  const onFinalRef = useRef(onFinalText);
  const onEndRef = useRef(onEnd);
  onFinalRef.current = onFinalText;
  onEndRef.current = onEnd;

  /**
   * `continuous: false` = stop by itself when you pause (Voice mode: "you finished your question").
   * Default (true) = keep listening until stop() (dictating into a text box).
   */
  function start(
    lang: string,
    { continuous = true, onReady }: { continuous?: boolean; onReady?: () => void } = {},
  ) {
    if (!Recognition) return;
    setError("");

    const rec = new Recognition();
    rec.lang = lang;
    rec.continuous = continuous;
    rec.interimResults = true;
    interimRef.current = "";
    // the mic takes a moment to really start (esp. Android) → tell the page WHEN to speak
    rec.onaudiostart = () => onReady?.();

    rec.onresult = (event) => {
      let interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0].transcript;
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
      if (event.error === "not-allowed") {
        setError("Microphone permission denied.");
      } else if (event.error === "no-speech") {
        setError("No speech heard. Try again.");
      } else {
        setError(`Speech error: ${event.error}`);
      }
    };

    rec.onend = () => {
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

  return { supported, listening, interim, error, start, stop };
}
