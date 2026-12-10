import { useEffect, useId, useState } from "react";
import { Button, IconButton, Tooltip } from "@mui/material";
import VolumeUpOutlinedIcon from "@mui/icons-material/VolumeUpOutlined";
import StopCircleOutlinedIcon from "@mui/icons-material/StopCircleOutlined";
import { useSpeechLang } from "./speech-langs";
import { getSpeakingOwner, speakText, speechSupported, stopSpeaking, subscribeSpeaker } from "./speaker";

type Props = {
  text: string;
  /** "icon" = small 🔊 (chat bubbles, top bars); "button" = 🔊 Read aloud */
  variant?: "icon" | "button";
  size?: "small" | "medium";
};

/**
 * 🔊 Read aloud with the device's built-in voice (free, works offline on phones).
 * One voice at a time app-wide; leaving the screen stops it.
 */
export default function SpeakButton({ text, variant = "icon", size = "small" }: Props) {
  const id = useId();
  const [preferred] = useSpeechLang();
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeSpeaker(() => setSpeaking(getSpeakingOwner() === id));
    window.speechSynthesis?.getVoices(); // Chrome loads voices lazily — warm them up
    return () => {
      unsubscribe();
      if (getSpeakingOwner() === id) stopSpeaking(); // leaving the screen stops the voice
    };
  }, [id]);

  if (!speechSupported || !text.trim()) return null;

  const toggle = () => (speaking ? stopSpeaking() : speakText(text, preferred, { id }));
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
