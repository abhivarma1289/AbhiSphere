import { useSmoothNavigate } from "../../../lib/useSmoothNavigate";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputBase,
  LinearProgress,
  Portal,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CheckIcon from "@mui/icons-material/Check";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import PushPinIcon from "@mui/icons-material/PushPin";
import PushPinOutlinedIcon from "@mui/icons-material/PushPinOutlined";
import { createNote, deleteNote, getNote, updateNote } from "../api";
import type { Note } from "../types";
import OriginalFile from "../components/OriginalFile";
import SpeakButton from "../../voice/SpeakButton";
import { usePageHeader } from "../../../layouts/header";

/**
 * ✏️ A note as its OWN SCREEN (not a popup): /dashboard/notes/:id  ·  /dashboard/notes/new
 * Clean writing space — a big title, the text, tags. Save is at the bottom on phones (thumb reach).
 */
export default function NoteEditorPage() {
  const { id } = useParams();
  const isNew = id === "new";
  const navigate = useSmoothNavigate(); // page changes cross-fade
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));

  const [note, setNote] = useState<Note | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [pinned, setPinned] = useState(false);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  // load the FULL note (search hits for documents only carry one part)
  useEffect(() => {
    if (isNew || !id) return;
    getNote(id)
      .then((n) => {
        setNote(n);
        setTitle(n.title);
        setContent(n.content);
        setTags(n.tags);
        setPinned(n.pinned);
      })
      .catch(() => setError("This note no longer exists."))
      .finally(() => setLoading(false));
  }, [id, isNew]);

  const back = () => navigate("/dashboard/notes");
  const changed =
    isNew ? !!(title.trim() || content.trim()) : !!note && (title !== note.title || content !== note.content || tags.join() !== note.tags.join() || pinned !== note.pinned);
  const canSave = !!title.trim() && changed && !saving;

  async function save() {
    setSaving(true);
    setError("");
    try {
      const input = { title: title.trim(), content, tags, pinned };
      if (isNew) await createNote(input);
      else await updateNote(id!, input);
      back();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
      setSaving(false);
    }
  }

  async function remove() {
    await deleteNote(id!);
    back();
  }

  function addTag() {
    const t = tagDraft.trim().replace(/^#/, "").toLowerCase();
    if (t && !tags.includes(t)) setTags([...tags, t]);
    setTagDraft("");
  }

  const pinButton = (
    <Tooltip title={pinned ? "Unpin" : "Pin"}>
      <IconButton onClick={() => setPinned(!pinned)} aria-label={pinned ? "unpin" : "pin"}>
        {pinned ? <PushPinIcon /> : <PushPinOutlinedIcon />}
      </IconButton>
    </Tooltip>
  );
  const speak = !isNew && <SpeakButton text={`${title}. ${content}`} size="medium" />;
  const del = !isNew && (
    <Tooltip title="Delete">
      <IconButton onClick={() => setConfirmDelete(true)} aria-label="delete">
        <DeleteOutlineIcon />
      </IconButton>
    </Tooltip>
  );

  // 📱 phones: title + small actions live in the app's top bar (← back is added by the layout)
  usePageHeader(
    isMobile
      ? {
          title: isNew ? "New note" : "",
          actions: (
            <>
              {speak}
              {pinButton}
              {del}
            </>
          ),
        }
      : {},
    [isMobile, isNew, pinned, title, content],
  );

  return (
    <Box sx={{ maxWidth: 760, mx: "auto", pb: isMobile ? 12 : 4 }}>
      {/* 💻 desktop toolbar */}
      {!isMobile && (
        <Stack direction="row" alignItems="center" spacing={0.5} sx={{ mb: 2 }}>
          <IconButton onClick={back} aria-label="back to notes">
            <ArrowBackIcon />
          </IconButton>
          <Typography sx={{ flex: 1, color: "text.secondary", fontWeight: 500 }}>{isNew ? "New note" : "Notes"}</Typography>
          {speak}
          {pinButton}
          {del}
          <Button variant="contained" onClick={() => void save()} disabled={!canSave} sx={{ ml: 1 }}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </Stack>
      )}

      {loading && <LinearProgress sx={{ mb: 2 }} />}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {!loading && (
        <Stack spacing={2}>
          {note?.source && <OriginalFile note={note} />}

          {/* 💻 a "sheet of paper" card on desktop · 📱 full-bleed on phones */}
          <Stack
            spacing={2}
            sx={{
              bgcolor: { md: "surface.main" },
              borderRadius: { md: 6 },
              p: { md: 4 },
              minHeight: { md: "58vh" },
            }}
          >

          {/* a clean writing space — no boxes */}
          <InputBase
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title"
            autoFocus={isNew}
            inputProps={{ maxLength: 160, "aria-label": "title" }}
            sx={{ fontSize: { xs: 24, md: 30 }, fontWeight: 600, letterSpacing: "-0.02em", px: 0.5 }}
          />
          <Box sx={{ height: "1px", bgcolor: "divider", mx: 0.5 }} />
          <InputBase
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={note?.source?.kind === "voice" ? "Transcript" : "Start writing…"}
            multiline
            minRows={isMobile ? 10 : 14}
            inputProps={{ maxLength: 300000, "aria-label": "note text" }}
            sx={{ fontSize: 16, lineHeight: 1.7, px: 0.5, alignItems: "flex-start", flex: 1 }}
          />

          {/* tags */}
          <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1} sx={{ px: 0.5 }}>
            {tags.map((t) => (
              <Chip key={t} label={`#${t}`} size="small" onDelete={() => setTags(tags.filter((x) => x !== t))} />
            ))}
            <InputBase
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  addTag();
                }
              }}
              onBlur={addTag}
              placeholder="+ Add tag"
              inputProps={{ maxLength: 30, enterKeyHint: "done", "aria-label": "add tag" }}
              sx={{ fontSize: 14, minWidth: 100, color: "text.secondary" }}
            />
          </Stack>
          {note && (
            <Typography variant="caption" color="text.secondary" sx={{ px: 0.5 }}>
              Edited {new Date(note.updatedAt).toLocaleString()}
            </Typography>
          )}
          </Stack>
        </Stack>
      )}

      {/* 📱 Save: a floating pill at the bottom-centre — appears only when there's something to save */}
      {isMobile && !loading && (
        <Portal>
        <Box
          sx={{
            position: "fixed",
            left: "50%",
            bottom: "calc(20px + env(safe-area-inset-bottom))",
            zIndex: (t) => t.zIndex.appBar,
            transform: canSave || saving ? "translate(-50%, 0)" : "translate(-50%, 140%)",
            opacity: canSave || saving ? 1 : 0,
            transition: "transform .3s cubic-bezier(.2,.8,.2,1), opacity .2s",
          }}
        >
          <Button
            variant="contained"
            size="large"
            startIcon={<CheckIcon />}
            onClick={() => void save()}
            disabled={!canSave}
            sx={{
              px: 4,
              py: 1.4,
              fontSize: 16,
              bgcolor: "surface.container",
              color: "surface.onContainer",
              boxShadow: "0 8px 24px rgba(0,0,0,.25)",
              "&:hover": { bgcolor: "surface.container" },
            }}
          >
            {saving ? "Saving…" : "Save"}
          </Button>
        </Box>
        </Portal>
      )}

      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)}>
        <DialogTitle>Delete note?</DialogTitle>
        <DialogContent>“{title}” will be permanently deleted{note?.source ? ", with its original file" : ""}.</DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={() => void remove()}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
