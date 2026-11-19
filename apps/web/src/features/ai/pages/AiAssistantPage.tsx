import { useRef, useState } from "react";
import {
  Alert,
  Box,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import MicIcon from "@mui/icons-material/Mic";
import MicOffIcon from "@mui/icons-material/MicOff";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import StopIcon from "@mui/icons-material/Stop";
import VolumeUpIcon from "@mui/icons-material/VolumeUp";
import VolumeOffIcon from "@mui/icons-material/VolumeOff";
import ReactMarkdown from "react-markdown";
import { streamTransform } from "../api";
import { useSpeechRecognition } from "../../voice/useSpeechRecognition";
import { useSpeechSynthesis } from "../../voice/useSpeechSynthesis";

// Must match the backend's OPERATION_INSTRUCTIONS / TONES keys (the API validates them).
const OPERATIONS = [
  { value: "fix-grammar", label: "Fix grammar" },
  { value: "summarize", label: "Summarize" },
  { value: "shorten", label: "Shorten" },
  { value: "expand", label: "Expand" },
  { value: "rephrase", label: "Rephrase" },
  { value: "tone", label: "Change tone" },
  { value: "translate", label: "Translate" },
  { value: "explain", label: "Explain" },
  { value: "extract-keywords", label: "Extract keywords" },
];

const TONES = ["professional", "friendly", "casual", "formal", "polite", "confident", "humorous"];

const LANGUAGES = [
  "English", "Telugu", "Hindi", "Tamil", "Kannada", "Malayalam", "Marathi", "Bengali",
  "Gujarati", "Spanish", "French", "German", "Japanese", "Chinese", "Arabic",
];

// Language the user SPEAKS in (BCP-47 codes the browser understands).
const SPEECH_LANGS = [
  { value: "en-IN", label: "English (India)" },
  { value: "en-US", label: "English (US)" },
  { value: "te-IN", label: "Telugu" },
  { value: "hi-IN", label: "Hindi" },
  { value: "ta-IN", label: "Tamil" },
];

// Translate target name → voice language code, so a Telugu answer is read in a Telugu voice.
const LANGUAGE_CODES: Record<string, string> = {
  English: "en-IN", Telugu: "te-IN", Hindi: "hi-IN", Tamil: "ta-IN", Kannada: "kn-IN",
  Malayalam: "ml-IN", Marathi: "mr-IN", Bengali: "bn-IN", Gujarati: "gu-IN", Spanish: "es-ES",
  French: "fr-FR", German: "de-DE", Japanese: "ja-JP", Chinese: "zh-CN", Arabic: "ar-SA",
};

type Status = "idle" | "streaming" | "done" | "error" | "stopped";

export default function AiAssistantPage() {
  const [operation, setOperation] = useState("fix-grammar");
  const [tone, setTone] = useState(""); // empty until the user picks one
  const [language, setLanguage] = useState("");
  const [text, setText] = useState("");
  const [output, setOutput] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");

  // 🎤 Voice input: each settled sentence is appended to the text box.
  const [speechLang, setSpeechLang] = useState("en-IN");
  const voiceOut = useSpeechSynthesis();
  const speech = useSpeechRecognition((finalText) =>
    setText((prev) => (prev ? `${prev.trimEnd()} ${finalText.trim()}` : finalText.trim())),
  );

  // Holds the current request's AbortController so Stop can cancel it.
  const controllerRef = useRef<AbortController | null>(null);

  async function handleRun() {
    const controller = new AbortController();
    controllerRef.current = controller;
    voiceOut.stop(); // don't keep reading the OLD answer
    setOutput("");
    setError("");
    setStatus("streaming");

    await streamTransform(
      {
        operation,
        text,
        ...(operation === "tone" && tone ? { tone } : {}),
        ...(operation === "translate" && language ? { language } : {}),
      },
      {
        onChunk: (piece) => setOutput((prev) => prev + piece), // append, never add spaces
        onDone: () => setStatus("done"),
        onError: (message) => {
          setError(message);
          setStatus("error");
        },
      },
      controller.signal,
    );

    controllerRef.current = null;
  }

  function handleStop() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setStatus("stopped");
  }

  const streaming = status === "streaming";

  // Run is only allowed when everything the chosen operation needs is filled in.
  const missingChoice =
    (operation === "tone" && !tone) || (operation === "translate" && !language);
  const canRun = text.trim().length > 0 && !missingChoice;

  // Enter = run, Shift+Enter = new line (like ChatGPT)
  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (canRun && !streaming && !speech.listening) void handleRun();
    }
  }

  return (
    <Stack spacing={2}>
      <Typography variant="h5">AI Assistant</Typography>

      {/* Phones: 2 compact columns so the text box stays near the top. Desktop: one row. */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(4, max-content)" },
          gap: { xs: 1.5, sm: 2 },
          "& .MuiTextField-root": { minWidth: { sm: 170 } },
        }}
      >
        <TextField
          select
          size="small"
          label="Operation"
          value={operation}
          onChange={(e) => setOperation(e.target.value)}
          disabled={streaming}
        >
          {OPERATIONS.map((o) => (
            <MenuItem key={o.value} value={o.value}>
              {o.label}
            </MenuItem>
          ))}
        </TextField>

        {operation === "tone" && (
          <TextField
            select
            size="small"
            label="Tone"
            value={tone}
            onChange={(e) => setTone(e.target.value)}
            disabled={streaming}
          >
            {TONES.map((t) => (
              <MenuItem key={t} value={t}>
                {t}
              </MenuItem>
            ))}
          </TextField>
        )}

        {operation === "translate" && (
          <TextField
            select
            size="small"
            label="Target language"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            disabled={streaming}
          >
            {LANGUAGES.map((l) => (
              <MenuItem key={l} value={l}>
                {l}
              </MenuItem>
            ))}
          </TextField>
        )}

        {speech.supported && (
          <TextField
            select
            size="small"
            label="I speak"
            value={speechLang}
            onChange={(e) => setSpeechLang(e.target.value)}
            disabled={speech.listening || streaming}
          >
            {SPEECH_LANGS.map((l) => (
              <MenuItem key={l.value} value={l.value}>
                {l.label}
              </MenuItem>
            ))}
          </TextField>
        )}
      </Box>

      <TextField
        label="Your text"
        placeholder={
          speech.listening
            ? "Listening… speak now"
            : "Type, or press the mic and speak…  (Enter to run, Shift+Enter for a new line)"
        }
        multiline
        minRows={4}
        // While listening, show the live "still guessing" words INSIDE the box,
        // right after what's already there. They become real text once final.
        value={
          speech.listening && speech.interim
            ? `${text}${text ? " " : ""}${speech.interim}`
            : text
        }
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        helperText={`${text.length} / 5000`}
        slotProps={{
          // readOnly (not disabled) while streaming, so the Stop button inside stays clickable
          // read-only while streaming (Stop stays clickable) and while listening
          // (the box shows text + live guesses, so typing would mix them up)
          htmlInput: { maxLength: 5000, readOnly: streaming || speech.listening },
          input: {
            // Buttons live INSIDE the box, bottom-right — like ChatGPT
            endAdornment: (
              <InputAdornment position="end" sx={{ alignSelf: "flex-end", mb: 1 }}>
                {speech.listening && (
                  <Typography
                    variant="caption"
                    color="error"
                    sx={{
                      mr: 0.5,
                      display: "flex",
                      alignItems: "center",
                      gap: 0.5,
                      // pulsing red dot = "recording"
                      "&::before": {
                        content: '""',
                        width: 8,
                        height: 8,
                        borderRadius: "50%",
                        bgcolor: "error.main",
                        animation: "pulse 1.2s ease-in-out infinite",
                      },
                      "@keyframes pulse": {
                        "0%, 100%": { opacity: 1 },
                        "50%": { opacity: 0.3 },
                      },
                    }}
                  >
                    Listening…
                  </Typography>
                )}
                {speech.supported && (
                  <Tooltip title={speech.listening ? "Stop listening" : "Speak"}>
                    <span>
                      <IconButton
                        onClick={
                          speech.listening ? speech.stop : () => speech.start(speechLang)
                        }
                        disabled={streaming}
                        color={speech.listening ? "error" : "default"}
                      >
                        {speech.listening ? <MicOffIcon /> : <MicIcon />}
                      </IconButton>
                    </span>
                  </Tooltip>
                )}

                {streaming ? (
                  <Tooltip title="Stop">
                    <IconButton onClick={handleStop} color="warning">
                      <StopIcon />
                    </IconButton>
                  </Tooltip>
                ) : (
                  <Tooltip title="Run">
                    <span>
                      <IconButton
                        onClick={() => void handleRun()}
                        disabled={!canRun || speech.listening}
                        color="primary"
                      >
                        <ArrowUpwardIcon />
                      </IconButton>
                    </span>
                  </Tooltip>
                )}
              </InputAdornment>
            ),
          },
        }}
      />

      {speech.error && <Alert severity="warning">{speech.error}</Alert>}
      {!speech.supported && (
        <Typography variant="body2" sx={{ opacity: 0.6 }}>
          Voice input isn't supported in this browser (try Chrome or Edge).
        </Typography>
      )}

      {error && <Alert severity="error">{error}</Alert>}
      {status === "stopped" && <Alert severity="info">Stopped.</Alert>}

      {(output || streaming) && (
        <Paper
          variant="outlined"
          sx={{
            p: { xs: 1.5, sm: 2 },
            minHeight: 80,
            overflowWrap: "anywhere", // long words/URLs wrap instead of overflowing
            "& pre": { overflowX: "auto" }, // code blocks scroll sideways
            // tidy spacing for Markdown elements (paragraphs, lists, headings)
            "& > :first-of-type": { mt: 0 },
            "& p": { my: 1 },
            "& ul, & ol": { my: 1, pl: 3 },
          }}
        >
          {/* Re-rendered on every chunk, so formatting appears while streaming.
              react-markdown does NOT render raw HTML from the model — safe by default. */}
          <ReactMarkdown>{output}</ReactMarkdown>
          {streaming && <span style={{ opacity: 0.5 }}>▍</span>}

          {/* 🔊 only once the answer is complete — reading half an answer would cut off */}
          {voiceOut.supported && !streaming && output && (
            <Stack direction="row" justifyContent="flex-end">
              <Tooltip title={voiceOut.speaking ? "Stop reading" : "Read aloud"}>
                <IconButton
                  size="small"
                  onClick={() =>
                    voiceOut.speaking
                      ? voiceOut.stop()
                      : voiceOut.speak(
                          output,
                          operation === "translate"
                            ? (LANGUAGE_CODES[language] ?? speechLang)
                            : speechLang,
                        )
                  }
                >
                  {voiceOut.speaking ? <VolumeOffIcon /> : <VolumeUpIcon />}
                </IconButton>
              </Tooltip>
            </Stack>
          )}
        </Paper>
      )}
    </Stack>
  );
}
