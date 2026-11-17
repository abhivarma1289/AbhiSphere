import { useEffect, useState } from "react";
import { splitIntoSentences, toSpeakableText } from "./speakable-text";

/**
 * React hook: text → voice.
 *   const { supported, speaking, speak, stop } = useSpeechSynthesis();
 *   speak(markdownAnswer, "en-IN");
 */
export function useSpeechSynthesis() {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const [speaking, setSpeaking] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (!supported) return;
    const synth = window.speechSynthesis;

    const load = () => setVoices(synth.getVoices());
    load();
    synth.addEventListener("voiceschanged", load);

    return () => {
      synth.removeEventListener("voiceschanged", load);
      synth.cancel();
    };
  }, [supported]);

  function speak(markdown: string, lang: string) {
    if (!supported) return;
    const synth = window.speechSynthesis;

    synth.cancel();

    const sentences = splitIntoSentences(toSpeakableText(markdown));
    if (sentences.length === 0) return;

    let voice = voices.find((v) => v.lang === lang);
    if (!voice) {
      const langPrefix = lang.split("-")[0];
      voice = voices.find((v) => v.lang.startsWith(langPrefix));
    }

    sentences.forEach((sentence, i) => {
      const u = new SpeechSynthesisUtterance(sentence);
      u.lang = lang;
      if (voice) u.voice = voice;
      if (i === sentences.length - 1) {
        u.onend = () => setSpeaking(false);
      }
      // cancel() fires "interrupted"/"canceled" on the OLD queue — possibly AFTER the
      // new speech started. Ignore those, or they'd flip `speaking` off mid-sentence.
      // (stop() already sets speaking=false itself.)
      u.onerror = (e) => {
        if (e.error !== "interrupted" && e.error !== "canceled") setSpeaking(false);
      };
      synth.speak(u);
    });
    setSpeaking(true);
  }

  function stop() {
    if (!supported) return;
    window.speechSynthesis.cancel(); // empties the queue immediately
    setSpeaking(false);
  }

  return { supported, speaking, speak, stop, voices };
}
