import { useRef, useState } from "react";
import { useSpeechRecognition } from "./useSpeechRecognition";
import { playChime } from "./sounds";

/**
 * 🎤 Dictation, the same everywhere in the app (chat box, notes search…):
 *   start() → the input turns into live waves (<DictationBar>)
 *   done()  → stop and hand the words to `onText`
 *   cancel()→ stop and throw the words away
 * If the browser stops listening by itself (long silence), the words are kept.
 */
export function useDictation(lang: string, onText: (text: string) => void) {
  const [active, setActive] = useState(false);
  const collected = useRef("");
  const ending = useRef<"listening" | "keep" | "discard">("listening");
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  const speech = useSpeechRecognition(
    (text) => {
      if (ending.current !== "discard") collected.current = `${collected.current} ${text}`.trim();
    },
    () => {
      const text = collected.current;
      const keep = ending.current !== "discard";
      collected.current = "";
      ending.current = "listening";
      setActive(false);
      if (keep && text) onTextRef.current(text);
    },
  );

  function start() {
    collected.current = "";
    ending.current = "listening";
    setActive(true);
    playChime("start");
    speech.start(lang); // keeps listening until done() / cancel()
  }
  function done() {
    ending.current = "keep";
    playChime("stop");
    speech.stop(); // the last words arrive, then onEnd hands them over
  }
  function cancel() {
    ending.current = "discard";
    playChime("cancel");
    speech.stop();
  }

  return {
    supported: speech.supported,
    active,
    talking: !!speech.interim, // words being recognised right now → tall waves
    error: speech.error,
    start,
    done,
    cancel,
  };
}
