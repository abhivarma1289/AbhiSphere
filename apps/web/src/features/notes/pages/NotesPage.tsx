import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  CardActions,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Fab,
  IconButton,
  LinearProgress,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import PushPinIcon from "@mui/icons-material/PushPin";
import PushPinOutlinedIcon from "@mui/icons-material/PushPinOutlined";
import { createNote, deleteNote, listNotes, updateNote } from "../api";
import type { Note, NoteInput } from "../types";
import NoteEditor from "../components/NoteEditor";

export default function NotesPage() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Note | null>(null);
  const [toDelete, setToDelete] = useState<Note | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await listNotes(tagFilter ?? undefined);
      setNotes(res.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load notes");
    } finally {
      setLoading(false);
    }
  }, [tagFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  function openNew() {
    setEditing(null);
    setEditorOpen(true);
  }

  async function handleSave(input: NoteInput) {
    if (editing) await updateNote(editing._id, input);
    else await createNote(input);
    await load();
  }

  async function togglePin(note: Note) {
    await updateNote(note._id, { pinned: !note.pinned });
    await load();
  }

  async function confirmDelete() {
    if (!toDelete) return;
    await deleteNote(toDelete._id);
    setToDelete(null);
    await load();
  }

  return (
    // extra bottom space on phones so the floating + never hides the last note
    <Box sx={{ maxWidth: 900, mx: "auto", pb: { xs: 10, sm: 0 } }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="h4" fontWeight={700} sx={{ fontSize: { xs: "1.75rem", sm: "2.125rem" } }}>
          Notes
        </Typography>
        {!isMobile && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={openNew}>
            New
          </Button>
        )}
      </Stack>

      {tagFilter && (
        <Box sx={{ mb: 2 }}>
          <Chip label={`#${tagFilter}`} onDelete={() => setTagFilter(null)} color="primary" />
        </Box>
      )}

      {loading && <LinearProgress sx={{ mb: 2 }} />}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Stack spacing={2}>
        {notes.map((n) => (
          <Card key={n._id} variant="outlined">
            <CardActionArea
              onClick={() => {
                setEditing(n);
                setEditorOpen(true);
              }}
            >
              <CardContent>
                <Typography variant="h6" sx={{ wordBreak: "break-word" }}>
                  {n.pinned && "📌 "}
                  {n.title}
                </Typography>
                {n.content && (
                  <Typography
                    color="text.secondary"
                    sx={{
                      mt: 0.5,
                      whiteSpace: "pre-wrap",
                      overflowWrap: "anywhere",
                      // show at most 4 lines in the list
                      display: "-webkit-box",
                      WebkitLineClamp: 4,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {n.content}
                  </Typography>
                )}
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                  Updated {new Date(n.updatedAt).toLocaleString()}
                </Typography>
              </CardContent>
            </CardActionArea>
            <CardActions sx={{ justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {n.tags.map((t) => (
                  <Chip key={t} label={`#${t}`} size="small" onClick={() => setTagFilter(t)} />
                ))}
              </Stack>
              <Stack direction="row">
                <Tooltip title={n.pinned ? "Unpin" : "Pin"}>
                  <IconButton onClick={() => void togglePin(n)}>
                    {n.pinned ? <PushPinIcon /> : <PushPinOutlinedIcon />}
                  </IconButton>
                </Tooltip>
                <Tooltip title="Delete">
                  <IconButton onClick={() => setToDelete(n)}>
                    <DeleteIcon />
                  </IconButton>
                </Tooltip>
              </Stack>
            </CardActions>
          </Card>
        ))}
        {!loading && notes.length === 0 && (
          <Typography color="text.secondary">
            {tagFilter
              ? "No notes with this tag."
              : `No notes yet — tap ${isMobile ? "+" : "New"} to add one.`}
          </Typography>
        )}
      </Stack>

      {/* Phones: big round "+" in thumb reach, bottom-right */}
      {isMobile && (
        <Fab
          color="primary"
          aria-label="new note"
          onClick={openNew}
          sx={{
            position: "fixed",
            right: 16,
            bottom: "calc(16px + env(safe-area-inset-bottom))",
          }}
        >
          <AddIcon />
        </Fab>
      )}

      <NoteEditor
        open={editorOpen}
        note={editing}
        onClose={() => setEditorOpen(false)}
        onSave={handleSave}
      />

      <Dialog open={!!toDelete} onClose={() => setToDelete(null)}>
        <DialogTitle>Delete note?</DialogTitle>
        <DialogContent>
          “{toDelete?.title}” will be permanently deleted.
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setToDelete(null)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={() => void confirmDelete()}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
