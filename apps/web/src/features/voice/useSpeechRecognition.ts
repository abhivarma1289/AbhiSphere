import { useRef, useState } from "react";
import { getSpeechRecognition, type SpeechRecognition } from "./speech-types";

/**
 * React hook: talk → text.
 *   const { supported, listening, interim, error, start, stop } = useSpeechRecognition(onFinalText);
 * `onFinalText` is called with each SETTLED sentence, so the page can append it to the text box.
 */
export function useSpeechRecognition(onFinalText: (text: string) => void) {
  const Recognition = getSpeechRecognition();
  const supported = Recognition !== null;

  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState(""); // live "still guessing" text
  const [error, setError] = useState("");
  const recRef = useRef<SpeechRecognition | null>(null);

  function start(lang: string) {
    if (!Recognition) return;
    setError("");

    const rec = new Recognition();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (event) => {
      let interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0].transcript;
        if (result.isFinal) {
          onFinalText(text);
        } else {
          interimText += text;
        }
      }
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
      setListening(false);
      setInterim("");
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
