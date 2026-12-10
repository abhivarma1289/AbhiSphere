import { useEffect, useId, useState } from "react";
import { Button, IconButton, Tooltip } from "@mui/material";
import VolumeUpOutlinedIcon from "@mui/icons-material/VolumeUpOutlined";
import StopCircleOutlinedIcon from "@mui/icons-material/StopCircleOutlined";
import { langForText, splitIntoSentences, toSpeakableText } from "./speakable-text";
import { useSpeechLang } from "./speech-langs";

/**
 * ONE voice at a time across the whole app: starting a new 🔊 stops the old one,
 * and every button knows whether it's the one speaking.
 */
let currentOwner: string | null = null;
const listeners = new Set<() => void>();
function setOwner(id: string | null) {
  currentOwner = id;
  listeners.forEach((l) => l());
}

const supported = typeof window !== "undefined" && "speechSynthesis" in window;

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  const prefix = lang.split("-")[0];
  return (
    voices.find((v) => v.lang.replace("_", "-") === lang && /google/i.test(v.name)) ?? // Google voices sound best on Android/Chrome
    voices.find((v) => v.lang.replace("_", "-") === lang) ??
    voices.find((v) => v.lang.startsWith(prefix))
  );
}

function speak(text: string, lang: string, id: string) {
  const synth = window.speechSynthesis;
  synth.cancel();
  const sentences = splitIntoSentences(toSpeakableText(text));
  if (sentences.length === 0) return;
  const voice = pickVoice(lang);
  setOwner(id);
  sentences.forEach((sentence, i) => {
    const u = new SpeechSynthesisUtterance(sentence); // one per sentence: Chrome cuts long ones off
    u.lang = lang;
    if (voice) u.voice = voice;
    if (i === sentences.length - 1) u.onend = () => currentOwner === id && setOwner(null);
    u.onerror = (e) => {
      if (e.error !== "interrupted" && e.error !== "canceled" && currentOwner === id) setOwner(null);
    };
    synth.speak(u);
  });
}

function stopSpeaking() {
  window.speechSynthesis.cancel();
  setOwner(null);
}

type Props = {
  text: string;
  /** "icon" = small 🔊 (chat bubbles, top bars); "button" = 🔊 Read aloud */
  variant?: "icon" | "button";
  size?: "small" | "medium";
};

/**
 * 🔊 Read aloud with the device's built-in voice (free, works offline on phones).
 * The voice language follows the text's script; Latin text uses your "I speak" accent.
 */
export default function SpeakButton({ text, variant = "icon", size = "small" }: Props) {
  const id = useId();
  const [preferred] = useSpeechLang();
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    const update = () => setSpeaking(currentOwner === id);
    listeners.add(update);
    window.speechSynthesis?.getVoices(); // Chrome loads voices lazily — warm them up
    return () => {
      listeners.delete(update);
      if (currentOwner === id) stopSpeaking(); // leaving the screen stops the voice
    };
  }, [id]);

  if (!supported || !text.trim()) return null;

  const toggle = () => (speaking ? stopSpeaking() : speak(text, langForText(text, preferred), id));
  const label = speaking ? "Stop reading" : "Read aloud";
  const icon = speaking ? <StopCircleOutlinedIcon color="primary" /> : <VolumeUpOutlinedIcon />;

  if (variant === "button") {
    return (
      <Button size={size} variant="outlined" startIcon={icon} onClick={toggle}>
        {speaking ? "Stop" : "Read aloud"}
      </Button>
    );
  }
  return (
    <Tooltip title={label}>
      <IconButton size={size} aria-label={label} onClick={toggle}>
        {icon}
      </IconButton>
    </Tooltip>
  );
}
