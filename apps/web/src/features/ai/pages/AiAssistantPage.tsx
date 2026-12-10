import { useSmoothNavigate } from "../../../lib/useSmoothNavigate";
import { useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  IconButton,
  InputBase,
  Snackbar,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import StopIcon from "@mui/icons-material/Stop";
import MicNoneOutlinedIcon from "@mui/icons-material/MicNoneOutlined";
import ContentCopyOutlinedIcon from "@mui/icons-material/ContentCopyOutlined";
import NoteAddOutlinedIcon from "@mui/icons-material/NoteAddOutlined";
import SpellcheckIcon from "@mui/icons-material/Spellcheck";
import ShortTextIcon from "@mui/icons-material/ShortText";
import CompressIcon from "@mui/icons-material/Compress";
import ExpandIcon from "@mui/icons-material/Expand";
import AutorenewIcon from "@mui/icons-material/Autorenew";
import MoodIcon from "@mui/icons-material/Mood";
import TranslateIcon from "@mui/icons-material/Translate";
import LightbulbOutlinedIcon from "@mui/icons-material/LightbulbOutlined";
import LocalOfferOutlinedIcon from "@mui/icons-material/LocalOfferOutlined";
import ReactMarkdown from "react-markdown";
import { streamTransform } from "../api";
import { createNote } from "../../notes/api";
import SpeakButton from "../../voice/SpeakButton";
import DictationBar from "../../../components/DictationBar";
import { useDictation } from "../../voice/useDictation";
import { useSpeechLang } from "../../voice/speech-langs";

// Must match the backend's OPERATION_INSTRUCTIONS / TONES keys (the API validates them).
const OPERATIONS = [
  { value: "fix-grammar", label: "Fix grammar", icon: SpellcheckIcon },
  { value: "summarize", label: "Summarize", icon: ShortTextIcon },
  { value: "shorten", label: "Shorten", icon: CompressIcon },
  { value: "expand", label: "Expand", icon: ExpandIcon },
  { value: "rephrase", label: "Rephrase", icon: AutorenewIcon },
  { value: "tone", label: "Change tone", icon: MoodIcon },
  { value: "translate", label: "Translate", icon: TranslateIcon },
  { value: "explain", label: "Explain", icon: LightbulbOutlinedIcon },
  { value: "extract-keywords", label: "Keywords", icon: LocalOfferOutlinedIcon },
];

const TONES = ["professional", "friendly", "casual", "formal", "polite", "confident", "humorous"];

const LANGUAGES = [
  "English", "Telugu", "Hindi", "Tamil", "Kannada", "Malayalam", "Marathi", "Bengali",
  "Gujarati", "Spanish", "French", "German", "Japanese", "Chinese", "Arabic",
];

type Status = "idle" | "streaming" | "done" | "error" | "stopped";

const roundButton = {
  width: 40,
  height: 40,
  bgcolor: "text.primary",
  color: "background.default",
  "&:hover": { bgcolor: "text.secondary" },
  "&.Mui-disabled": { bgcolor: "action.disabledBackground", color: "action.disabled" },
} as const;

/** ✨ AI Tools: pick what to do → write or speak → get a result you can copy, hear, or save as a note. */
export default function AiAssistantPage() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const navigate = useSmoothNavigate(); // page changes cross-fade
  const [operation, setOperation] = useState("fix-grammar");
  const [tone, setTone] = useState("");
  const [language, setLanguage] = useState("");
  const [text, setText] = useState("");
  const [output, setOutput] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const controllerRef = useRef<AbortController | null>(null);

  // 🎤 the app-wide dictation (waves bar, ✓ / ✕)
  const [speechLang] = useSpeechLang();
  const dictation = useDictation(speechLang, (words) => setText((prev) => (prev ? `${prev.trimEnd()} ${words}` : words)));

  const streaming = status === "streaming";
  const missingChoice = (operation === "tone" && !tone) || (operation === "translate" && !language);
  const canRun = text.trim().length > 0 && !missingChoice;
  const op = OPERATIONS.find((o) => o.value === operation)!;

  async function handleRun() {
    if (!canRun || streaming) return;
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
        onChunk: (piece) => setOutput((prev) => prev + piece),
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

  async function copy() {
    try {
      await navigator.clipboard.writeText(output);
      setToast("Copied");
    } catch {
      setToast("Couldn't copy — select the text instead");
    }
  }

  async function saveAsNote() {
    try {
      const note = await createNote({ title: `${op.label}: ${text.trim().slice(0, 50)}`, content: output, tags: ["ai"] });
      setToast("Saved to your notes");
      setTimeout(() => navigate(`/dashboard/notes/${note._id}`), 600);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the note");
    }
  }

  const choiceChips = (items: string[], value: string, set: (v: string) => void) => (
    <Stack direction="row" spacing={1} sx={{ overflowX: "auto", pb: 0.5, scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } }}>
      {items.map((v) => (
        <Chip
          key={v}
          label={v.charAt(0).toUpperCase() + v.slice(1)}
          size="small"
          color={value === v ? "primary" : "default"}
          variant={value === v ? "filled" : "outlined"}
          onClick={() => set(v)}
          disabled={streaming}
        />
      ))}
    </Stack>
  );

  return (
    <Box sx={{ maxWidth: 800, mx: "auto", pb: 4 }}>
      {!isMobile && (
        <Box sx={{ mb: 2.5 }}>
          <Typography variant="h4">AI Tools</Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5 }}>
            Fix, shorten, translate or change the tone of any text.
          </Typography>
        </Box>
      )}

      {/* what to do — chips with icons, swipe sideways on phones */}
      <Stack
        direction="row"
        spacing={1}
        sx={{ mb: 1.5, overflowX: { xs: "auto", md: "visible" }, flexWrap: { md: "wrap" }, rowGap: 1, pb: 0.5, scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } }}
      >
        {OPERATIONS.map((o) => (
          <Chip
            key={o.value}
            icon={<o.icon />}
            label={o.label}
            color={operation === o.value ? "primary" : "default"}
            variant={operation === o.value ? "filled" : "outlined"}
            onClick={() => setOperation(o.value)}
            disabled={streaming}
            sx={{ height: 36, borderRadius: 999, flexShrink: 0 }}
          />
        ))}
      </Stack>

      {/* extra choice for tone / translate — slides open */}
      <Collapse in={operation === "tone"}>
        <Box sx={{ mb: 1.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ px: 0.5 }}>
            Tone
          </Typography>
          {choiceChips(TONES, tone, setTone)}
        </Box>
      </Collapse>
      <Collapse in={operation === "translate"}>
        <Box sx={{ mb: 1.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ px: 0.5 }}>
            Translate to
          </Typography>
          {choiceChips(LANGUAGES, language, setLanguage)}
        </Box>
      </Collapse>

      {/* composer — the same look as AI Chat */}
      {dictation.active ? (
        <DictationBar talking={dictation.talking} onCancel={dictation.cancel} onDone={dictation.done} />
      ) : (
        <Box
          sx={{
            bgcolor: "surface.main",
            borderRadius: 6,
            px: 1,
            pt: 1,
            pb: 0.75,
            border: "1px solid transparent",
            transition: "border-color .2s, box-shadow .2s",
            "&:focus-within": { borderColor: "divider", boxShadow: "0 4px 18px rgba(0,0,0,.12)" },
          }}
        >
          <InputBase
            fullWidth
            multiline
            minRows={isMobile ? 4 : 5}
            maxRows={14}
            placeholder="Paste or type your text… (Enter to run, Shift+Enter for a new line)"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleRun();
              }
            }}
            inputProps={{ maxLength: 5000, "aria-label": "your text", readOnly: streaming }}
            sx={{ px: 1.25, py: 0.75, fontSize: 16, lineHeight: 1.55 }}
          />
          <Stack direction="row" alignItems="center" spacing={0.5} sx={{ mt: 0.5 }}>
            <Typography variant="caption" color="text.secondary" sx={{ pl: 1.25, flex: 1 }}>
              {missingChoice ? (operation === "tone" ? "Pick a tone above" : "Pick a language above") : `${text.length} / 5000`}
            </Typography>
            {dictation.supported && !streaming && (
              <Tooltip title="Dictate">
                <IconButton aria-label="dictate" onClick={dictation.start}>
                  <MicNoneOutlinedIcon />
                </IconButton>
              </Tooltip>
            )}
            {streaming ? (
              <IconButton aria-label="stop" onClick={handleStop} sx={roundButton}>
                <StopIcon />
              </IconButton>
            ) : (
              <Tooltip title={op.label}>
                <span>
                  <IconButton aria-label="run" onClick={() => void handleRun()} disabled={!canRun} sx={roundButton}>
                    <ArrowUpwardIcon />
                  </IconButton>
                </span>
              </Tooltip>
            )}
          </Stack>
        </Box>
      )}

      {dictation.error && <Alert severity="warning" sx={{ mt: 2 }}>{dictation.error}</Alert>}
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      {status === "stopped" && <Alert severity="info" sx={{ mt: 2 }}>Stopped.</Alert>}

      {/* result */}
      {(output || streaming) && (
        <Box
          sx={{
            mt: 2.5,
            bgcolor: "surface.main",
            borderRadius: 6,
            p: { xs: 2, sm: 2.5 },
            animation: "resultIn .5s cubic-bezier(.16,1,.3,1) backwards",
            "@keyframes resultIn": { from: { opacity: 0, transform: "translateY(10px)" }, to: { opacity: 1, transform: "none" } },
          }}
        >
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
            <op.icon sx={{ fontSize: 18, color: "primary.main" }} />
            <Typography sx={{ flex: 1, fontWeight: 600, fontSize: 14 }}>
              {op.label}
              {operation === "translate" && language ? ` → ${language}` : ""}
              {operation === "tone" && tone ? ` → ${tone}` : ""}
            </Typography>
          </Stack>
          <Box
            sx={{
              overflowWrap: "anywhere",
              lineHeight: 1.65,
              "& pre": { overflowX: "auto" },
              "& > :first-of-type": { mt: 0 },
              "& p": { my: 1 },
              "& ul, & ol": { my: 1, pl: 3 },
            }}
          >
            {/* react-markdown does NOT render raw HTML from the model — safe by default */}
            <ReactMarkdown>{output}</ReactMarkdown>
            {streaming && <span style={{ opacity: 0.5 }}>▍</span>}
          </Box>
          {!streaming && output && (
            <Stack direction="row" alignItems="center" spacing={0.5} sx={{ mt: 1.5, flexWrap: "wrap" }}>
              <Button size="small" startIcon={<ContentCopyOutlinedIcon />} onClick={() => void copy()}>
                Copy
              </Button>
              <Button size="small" startIcon={<NoteAddOutlinedIcon />} onClick={() => void saveAsNote()}>
                Save as note
              </Button>
              <Box sx={{ flex: 1 }} />
              <SpeakButton text={output} size="medium" />
            </Stack>
          )}
        </Box>
      )}

      <Snackbar
        open={!!toast}
        autoHideDuration={2500}
        onClose={() => setToast("")}
        message={toast}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        sx={{ bottom: { xs: "calc(16px + var(--bottom-nav, 0px)) !important", md: 24 } }}
      />
    </Box>
  );
}
