import { useEffect, useState } from "react";
import { Alert, Box, Button, Paper, Stack, Typography } from "@mui/material";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import MicNoneOutlinedIcon from "@mui/icons-material/MicNoneOutlined";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import DownloadOutlinedIcon from "@mui/icons-material/DownloadOutlined";
import { fetchOriginalFile } from "../api";
import type { Note } from "../types";
import FileViewer from "./FileViewer";
import { canView, kindOf, saveBlob } from "../fileUtils";

/**
 * "📄 resume.pdf · 0.2 MB   [View] [Download]" — shown inside a document note.
 * Voice notes get [▶ Play] → an audio player instead of View.
 */
export default function OriginalFile({ note }: { note: Note }) {
  const [viewing, setViewing] = useState(false);
  const [busy, setBusy] = useState<"" | "download" | "play">("");
  const [error, setError] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const source = note.source;

  // free the audio from memory when the note closes
  useEffect(() => () => void (audioUrl && URL.revokeObjectURL(audioUrl)), [audioUrl]);

  if (!source) return null;
  const isAudio = kindOf(source.fileName) === "audio";

  async function play() {
    setBusy("play");
    setError("");
    try {
      setAudioUrl(URL.createObjectURL(await fetchOriginalFile(note._id)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the recording");
    } finally {
      setBusy("");
    }
  }

  async function download() {
    setBusy("download");
    setError("");
    try {
      saveBlob(await fetchOriginalFile(note._id), source!.fileName);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not download the file");
    } finally {
      setBusy("");
    }
  }

  return (
    <Paper variant="outlined" sx={{ p: 1.5 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
        {isAudio ? <MicNoneOutlinedIcon color="action" /> : <DescriptionOutlinedIcon color="action" />}
        <Typography variant="body2" sx={{ flex: 1, minWidth: 0, wordBreak: "break-word" }}>
          {source.ocr && "📷 "}
          {source.fileName}
          <Typography component="span" variant="caption" color="text.secondary">
            {" "}· {(source.size / 1024 / 1024).toFixed(1)} MB
          </Typography>
        </Typography>
      </Stack>

      {source.fileId ? (
        <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
          {isAudio && !audioUrl && (
            <Button
              size="small"
              variant="contained"
              startIcon={<PlayArrowIcon />}
              onClick={() => void play()}
              disabled={!!busy}
              sx={{ flex: { xs: 1, sm: "none" } }}
            >
              {busy === "play" ? "Loading…" : "Play"}
            </Button>
          )}
          {canView(source.fileName) && (
            <Button
              size="small"
              variant="outlined"
              startIcon={<VisibilityOutlinedIcon />}
              onClick={() => setViewing(true)}
              disabled={!!busy}
              sx={{ flex: { xs: 1, sm: "none" } }}
            >
              View
            </Button>
          )}
          <Button
            size="small"
            variant="outlined"
            startIcon={<DownloadOutlinedIcon />}
            onClick={() => void download()}
            disabled={!!busy}
            sx={{ flex: { xs: 1, sm: "none" } }}
          >
            {busy === "download" ? "Downloading…" : "Download"}
          </Button>
        </Stack>
      ) : (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
          Original file not kept — it was uploaded before originals were stored. Upload it again to keep it.
        </Typography>
      )}

      {audioUrl && (
        <Box component="audio" controls autoPlay src={audioUrl} sx={{ display: "block", width: "100%", mt: 1 }} />
      )}
      {source.kind === "voice" && (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
          The text below was written down by AI from your recording — play it if something looks wrong.
        </Typography>
      )}
      {source.ocr && (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
          The text below was read from the image by AI — check the original if something looks wrong.
        </Typography>
      )}
      {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}

      {source.fileId && (
        <FileViewer
          open={viewing}
          noteId={note._id}
          fileName={source.fileName}
          onClose={() => setViewing(false)}
        />
      )}
    </Paper>
  );
}
