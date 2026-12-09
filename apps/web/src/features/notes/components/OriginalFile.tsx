import { useState } from "react";
import { Alert, Button, Paper, Stack, Typography } from "@mui/material";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import DownloadOutlinedIcon from "@mui/icons-material/DownloadOutlined";
import { fetchOriginalFile } from "../api";
import type { Note } from "../types";
import FileViewer from "./FileViewer";
import { canView, saveBlob } from "../fileUtils";

/** "📄 resume.pdf · 0.2 MB   [View] [Download]" — shown inside a document note. */
export default function OriginalFile({ note }: { note: Note }) {
  const [viewing, setViewing] = useState(false);
  const [busy, setBusy] = useState<"" | "download">("");
  const [error, setError] = useState("");
  const source = note.source;
  if (!source) return null;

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
        <DescriptionOutlinedIcon color="action" />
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
