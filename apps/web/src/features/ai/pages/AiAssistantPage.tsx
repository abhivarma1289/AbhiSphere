import { useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import ReactMarkdown from "react-markdown";
import { streamTransform } from "../api";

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

type Status = "idle" | "streaming" | "done" | "error" | "stopped";

export default function AiAssistantPage() {
  const [operation, setOperation] = useState("fix-grammar");
  const [tone, setTone] = useState(""); // empty until the user picks one
  const [language, setLanguage] = useState("");
  const [text, setText] = useState("");
  const [output, setOutput] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");

  // Holds the current request's AbortController so Stop can cancel it.
  const controllerRef = useRef<AbortController | null>(null);

  async function handleRun() {
    const controller = new AbortController();
    controllerRef.current = controller;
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

  return (
    <Stack spacing={2}>
      <Typography variant="h5">AI Assistant</Typography>

      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
        <TextField
          select
          label="Operation"
          value={operation}
          onChange={(e) => setOperation(e.target.value)}
          sx={{ minWidth: 200 }}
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
            label="Tone"
            value={tone}
            onChange={(e) => setTone(e.target.value)}
            sx={{ minWidth: 160 }}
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
            label="Target language"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            sx={{ minWidth: 180 }}
            disabled={streaming}
          >
            {LANGUAGES.map((l) => (
              <MenuItem key={l} value={l}>
                {l}
              </MenuItem>
            ))}
          </TextField>
        )}
      </Stack>

      <TextField
        label="Your text"
        multiline
        minRows={5}
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={streaming}
        helperText={`${text.length} / 5000`}
        slotProps={{ htmlInput: { maxLength: 5000 } }}
      />

      <Box>
        {streaming ? (
          <Button variant="outlined" color="warning" onClick={handleStop}>
            Stop
          </Button>
        ) : (
          <Button variant="contained" onClick={handleRun} disabled={!canRun}>
            Run
          </Button>
        )}
      </Box>

      {error && <Alert severity="error">{error}</Alert>}
      {status === "stopped" && <Alert severity="info">Stopped.</Alert>}

      {(output || streaming) && (
        <Paper
          variant="outlined"
          sx={{
            p: 2,
            minHeight: 80,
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
        </Paper>
      )}
    </Stack>
  );
}
