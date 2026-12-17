import { useEffect, useState } from "react";
import {
  Box,
  Button,
  MenuItem,
  Slider,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import StopIcon from "@mui/icons-material/Stop";
import { deviceVoices, getSpeakingOwner, speakText, stopSpeaking, subscribeSpeaker } from "./speaker";
import { genderHint, useVoicePrefs, type Tone } from "./voice-prefs";
import { playChime } from "./sounds";
import { APP_SHORT_NAME } from "../../config/brand";

/** What the preview says, in the language you speak. */
const SAMPLE: Record<string, string> = {
  en: `Hi, I'm ${APP_SHORT_NAME}. Your car insurance renewal is due on Friday.`,
  hi: "नमस्ते, मैं ऑरा हूँ। आपका कार बीमा शुक्रवार को रिन्यू करना है।",
  te: "నమస్తే, నేను ఆరా. మీ కారు బీమా శుక్రవారం రిన్యూ చేయాలి.",
  ta: "வணக்கம், நான் ஆரா. உங்கள் கார் காப்பீடு வெள்ளிக்கிழமை புதுப்பிக்க வேண்டும்.",
};

const PREVIEW_ID = "voice-preview";

/**
 * 🗣️ Assistant voice: pick a device voice (👩/👨 when the name tells us), a tone
 * (deeper ↔ brighter = male-ish ↔ female-ish), speed, and sound effects. ▶ Preview to hear it.
 */
export default function VoiceSettings({ lang }: { lang: string }) {
  const [prefs, setPrefs] = useVoicePrefs();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(deviceVoices);
  const [previewing, setPreviewing] = useState(false);
  const prefix = lang.split("-")[0];

  // Chrome loads voices a moment after the page opens
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const load = () => setVoices(deviceVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    const unsubscribe = subscribeSpeaker(() => setPreviewing(getSpeakingOwner() === PREVIEW_ID));
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", load);
      unsubscribe();
      if (getSpeakingOwner() === PREVIEW_ID) stopSpeaking();
    };
  }, []);

  const forLang = voices.filter((v) => v.lang.replace("_", "-").startsWith(prefix));
  const chosenAvailable = forLang.some((v) => v.name === prefs.voiceName);

  function preview() {
    if (previewing) return stopSpeaking();
    // no voice for this language on the device → an English voice would garble it; preview in English
    if (forLang.length === 0) speakText(SAMPLE.en, "en-IN", { id: PREVIEW_ID });
    else speakText(SAMPLE[prefix] ?? SAMPLE.en, lang, { id: PREVIEW_ID });
  }

  return (
    <Stack spacing={2.5} sx={{ mt: 2.5 }}>
      {/* 🏷️ your name for the assistant — it introduces itself with it ("Hey Aura") */}
      <TextField
        fullWidth
        size="small"
        label="Assistant's name"
        value={prefs.assistantName}
        onChange={(e) => setPrefs({ assistantName: e.target.value.replace(/[^\p{L}\p{M} '-]/gu, "").slice(0, 20) })}
        onBlur={() => !prefs.assistantName.trim() && setPrefs({ assistantName: "Aura" })}
        helperText={`Call it "${prefs.assistantName.trim() || "Aura"}" or "Hey ${prefs.assistantName.trim() || "Aura"}" in live voice`}
        slotProps={{ inputLabel: { shrink: true } }}
      />
      {/* which voice */}
      <TextField
        select
        fullWidth
        size="small"
        label="Assistant voice"
        value={chosenAvailable ? prefs.voiceName : ""}
        onChange={(e) => setPrefs({ voiceName: e.target.value })}
        helperText={
          forLang.length === 0
            ? "This device has no voice for this language — it can't speak it naturally. (Phones usually have one; desktops often don't.)"
            : `${forLang.length} voice${forLang.length === 1 ? "" : "s"} on this device`
        }
        slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
      >
        <MenuItem value="">✨ Automatic (best for the language)</MenuItem>
        {forLang.map((v) => {
          const g = genderHint(v.name);
          return (
            <MenuItem key={v.name} value={v.name}>
              {g === "female" ? "👩 " : g === "male" ? "👨 " : "🗣️ "}
              {v.name}
              <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                {v.lang}
                {v.localService ? "" : " · online"}
              </Typography>
            </MenuItem>
          );
        })}
      </TextField>

      {/* tone = pitch — makes one voice sound deeper (male-ish) or brighter (female-ish) */}
      <Box>
        <Typography variant="body2" fontWeight={600} sx={{ mb: 1 }}>
          Tone
        </Typography>
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          value={prefs.tone}
          onChange={(_, t: Tone | null) => t && setPrefs({ tone: t })}
          sx={{ "& .MuiToggleButton-root": { textTransform: "none", borderRadius: 999, py: 0.9 }, gap: 1, "& .MuiToggleButtonGroup-grouped": { border: 1, borderColor: "divider", borderRadius: "999px !important" } }}
        >
          <ToggleButton value="deeper">Deeper</ToggleButton>
          <ToggleButton value="natural">Natural</ToggleButton>
          <ToggleButton value="brighter">Brighter</ToggleButton>
        </ToggleButtonGroup>
      </Box>

      {/* speed */}
      <Box>
        <Stack direction="row" justifyContent="space-between">
          <Typography variant="body2" fontWeight={600}>
            Speed
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {prefs.rate.toFixed(1)}×
          </Typography>
        </Stack>
        <Slider
          min={0.7}
          max={1.4}
          step={0.1}
          value={prefs.rate}
          onChange={(_, v) => setPrefs({ rate: v as number })}
          aria-label="speaking speed"
        />
      </Box>

      <Button variant="contained" startIcon={previewing ? <StopIcon /> : <PlayArrowIcon />} onClick={preview} sx={{ alignSelf: "flex-start" }}>
        {previewing ? "Stop" : "Preview voice"}
      </Button>

      {/* sound effects */}
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Box>
          <Typography variant="body2" fontWeight={600}>
            Sound effects
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Soft chimes when the mic starts, stops and sends
          </Typography>
        </Box>
        <Switch
          checked={prefs.sounds}
          onChange={(e) => {
            setPrefs({ sounds: e.target.checked });
            if (e.target.checked) setTimeout(() => playChime("start"), 50); // let you hear it
          }}
          inputProps={{ "aria-label": "sound effects" }}
        />
      </Stack>

      {/* 👂 wake word */}
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Box>
          <Typography variant="body2" fontWeight={600}>
            Wake word — "Hey {prefs.assistantName.trim() || "Aura"}"
          </Typography>
          <Typography variant="caption" color="text.secondary">
            While AuraOrbit is open on screen, say it to start a live voice chat (e.g. "Hey {prefs.assistantName.trim() || "Aura"}, what's due today?"). Not in the background or with the screen off.
          </Typography>
        </Box>
        <Switch checked={prefs.wakeWord} onChange={(e) => setPrefs({ wakeWord: e.target.checked })} inputProps={{ "aria-label": "wake word" }} />
      </Stack>

      {/* 🎧 live voice with headphones: no echo cancelling → normal media sound + volume buttons */}
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Box>
          <Typography variant="body2" fontWeight={600}>
            Live voice with headphones
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Fuller sound and normal volume buttons. Leave off on the loudspeaker (the AI would hear itself).
          </Typography>
        </Box>
        <Switch checked={prefs.headphones} onChange={(e) => setPrefs({ headphones: e.target.checked })} inputProps={{ "aria-label": "live voice with headphones" }} />
      </Stack>
    </Stack>
  );
}
