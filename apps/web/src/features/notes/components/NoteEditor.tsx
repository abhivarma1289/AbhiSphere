import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import type { Note, NoteInput } from "../types";
import OriginalFile from "./OriginalFile";

type Props = {
  open: boolean;
  note: Note | null; // null = creating a new note
  onClose: () => void;
  onSave: (input: NoteInput) => Promise<void>;
};

/** Create / edit dialog. Full-screen on phones. */
export default function NoteEditor({ open, note, onClose, onSave }: Props) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [tags, setTags] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Fill the form whenever the dialog opens
  useEffect(() => {
    if (!open) return;
    setTitle(note?.title ?? "");
    setContent(note?.content ?? "");
    setTags(note?.tags.join(", ") ?? "");
    setError("");
  }, [open, note]);

  async function handleSave() {
    setSaving(true);
    setError("");
    try {
      await onSave({
        title: title.trim(),
        content,
        tags: tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" fullScreen={fullScreen}>
      <DialogTitle>{note ? "Edit note" : "New note"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {note?.source && <OriginalFile note={note} />}
          <TextField
            label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            autoFocus
            slotProps={{ htmlInput: { maxLength: 160 } }}
          />
          <TextField
            label={note?.source?.kind === "voice" ? "Transcript" : note?.source ? "Text (from the file)" : "Note"}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            multiline
            minRows={8}
            slotProps={{ htmlInput: { maxLength: 20000 } }}
          />
          <TextField
            label="Tags"
            placeholder="home, shopping"
            helperText="Comma-separated"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
          />
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={handleSave} disabled={!title.trim() || saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
