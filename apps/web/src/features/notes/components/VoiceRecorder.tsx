import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogContent,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import MicIcon from "@mui/icons-material/Mic";
import StopIcon from "@mui/icons-material/Stop";
import CloseIcon from "@mui/icons-material/Close";
import { createVoiceNote } from "../api";
import type { Note } from "../types";
import { SPEECH_LANGS, useSpeechLang } from "../../voice/speech-langs";
import { useBackButton } from "../../../lib/useBackButton";
import { playChime } from "../../voice/sounds";

/** Auto-stop so a forgotten recording can't grow forever (≈ 5 MB at phone quality). */
const MAX_SECONDS = 10 * 60;

/** The first format this browser can record (Chrome → webm, iPhone → mp4, Firefox → ogg). */
function pickMimeType(): string {
  const options = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"];
  return options.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

function mmss(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

type Phase = "idle" | "recording" | "saving";

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved: (note: Note, searchable: boolean) => void;
};

/**
 * 🎤 Voice note recorder: tap → speak → tap stop → the server transcribes it (AI)
 * and saves it as a note. Bottom sheet on phones, small dialog on desktop.
 */
export default function VoiceRecorder({ open, onClose, onSaved }: Props) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const [lang, setLang] = useSpeechLang(); // same "I speak" setting as the search mic
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardRef = useRef(false); // true = "cancel", don't upload

  /** Turn the mic OFF (the browser's red mic indicator goes away). */
  function releaseMic() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  // reset when opened; always free the mic when closed/unmounted
  useEffect(() => {
    if (open) {
      setPhase("idle");
      setSeconds(0);
      setError("");
    }
    return () => {
      discardRef.current = true;
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      releaseMic();
    };
  }, [open]);

  // timer + auto-stop
  useEffect(() => {
    if (phase !== "recording") return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [phase]);
  useEffect(() => {
    if (phase === "recording" && seconds >= MAX_SECONDS) stop();
  }, [phase, seconds]);

  async function start() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(
        window.isSecureContext
          ? "This browser can't record audio."
          : "Recording needs a secure (https) page. Open the app via https or localhost.",
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];
      discardRef.current = false;
      recorder.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
      recorder.onstop = () => {
        releaseMic();
        if (discardRef.current) return;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mimeType || "audio/webm" });
        void upload(blob);
      };
      recorder.start(1000); // a chunk every second → nothing lost if the tab struggles
      playChime("start");
      setSeconds(0);
      setPhase("recording");
    } catch (e) {
      releaseMic();
      const name = e instanceof DOMException ? e.name : "";
      setError(
        name === "NotAllowedError"
          ? "Microphone permission was denied. Allow the mic for this site and try again."
          : name === "NotFoundError"
            ? "No microphone found."
            : "Could not start recording.",
      );
    }
  }

  function stop() {
    if (recorderRef.current?.state === "recording") {
      if (!discardRef.current) playChime("stop");
      recorderRef.current.stop(); // → onstop → upload
    }
  }

  function cancel() {
    if (recorderRef.current?.state === "recording") playChime("cancel");
    discardRef.current = true;
    stop();
    releaseMic();
    onClose();
  }

  async function upload(blob: Blob) {
    if (blob.size < 1000) {
      setError("That was too short — hold on a second longer.");
      setPhase("idle");
      return;
    }
    setPhase("saving");
    try {
      const res = await createVoiceNote(blob, lang);
      onSaved(res.note, res.embedded);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the voice note");
      setPhase("idle");
    }
  }

  useBackButton(open, cancel); // 📱 phone Back = Cancel (throws the recording away)

  const recording = phase === "recording";
  const saving = phase === "saving";

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : cancel}
      fullWidth
      maxWidth="xs"
      // phones: a bottom sheet in thumb reach
      sx={isMobile ? { "& .MuiDialog-container": { alignItems: "flex-end" } } : undefined}
      slotProps={{
        paper: {
          sx: isMobile
            ? { m: 0, width: "100%", maxWidth: "100%", borderRadius: "16px 16px 0 0", pb: "env(safe-area-inset-bottom)" }
            : undefined,
        },
      }}
    >
      <Stack direction="row" alignItems="center" sx={{ px: 2, pt: 1.5 }}>
        <Typography variant="h6" sx={{ flex: 1 }}>
          Voice note
        </Typography>
        <IconButton aria-label="close" onClick={cancel} disabled={saving}>
          <CloseIcon />
        </IconButton>
      </Stack>

      <DialogContent>
        <Stack spacing={2.5} alignItems="center" sx={{ py: 1 }}>
          <TextField
            select
            size="small"
            label="I speak"
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            disabled={recording || saving}
            sx={{ minWidth: 200 }}
          >
            {SPEECH_LANGS.map((l) => (
              <MenuItem key={l.value} value={l.value}>
                {l.label}
              </MenuItem>
            ))}
          </TextField>

          <Typography variant="h3" sx={{ fontVariantNumeric: "tabular-nums", color: recording ? "error.main" : "text.secondary" }}>
            {mmss(seconds)}
          </Typography>

          {/* the big button: mic → stop */}
          <Box sx={{ position: "relative" }}>
            {recording && (
              <Box
                sx={{
                  position: "absolute",
                  inset: -10,
                  borderRadius: "50%",
                  bgcolor: "error.main",
                  opacity: 0.2,
                  animation: "pulse 1.4s ease-out infinite",
                  "@keyframes pulse": {
                    "0%": { transform: "scale(0.9)", opacity: 0.35 },
                    "100%": { transform: "scale(1.25)", opacity: 0 },
                  },
                }}
              />
            )}
            <IconButton
              aria-label={recording ? "stop recording" : "start recording"}
              onClick={recording ? stop : () => void start()}
              disabled={saving}
              sx={{
                width: 88,
                height: 88,
                bgcolor: recording ? "error.main" : "primary.main",
                color: "#fff",
                "&:hover": { bgcolor: recording ? "error.dark" : "primary.dark" },
              }}
            >
              {recording ? <StopIcon sx={{ fontSize: 44 }} /> : <MicIcon sx={{ fontSize: 44 }} />}
            </IconButton>
          </Box>

          <Typography variant="body2" color="text.secondary" align="center">
            {saving
              ? "Writing down what you said… (a few seconds)"
              : recording
                ? "Listening… tap stop when you're done."
                : "Tap the mic and speak. AI writes it down and gives it a title."}
          </Typography>

          {error && (
            <Alert severity="error" sx={{ width: "100%" }}>
              {error}
            </Alert>
          )}
          {recording && (
            <Button color="inherit" onClick={cancel}>
              Cancel
            </Button>
          )}
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
