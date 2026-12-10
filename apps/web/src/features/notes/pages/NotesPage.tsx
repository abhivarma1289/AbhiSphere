import { useCallback, useEffect, useRef, useState } from "react";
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
  Backdrop,
  SpeedDial,
  SpeedDialAction,
  SpeedDialIcon,
  IconButton,
  InputAdornment,
  Snackbar,
  Menu,
  MenuItem,
  LinearProgress,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import EditNoteIcon from "@mui/icons-material/EditNote";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import MicNoneOutlinedIcon from "@mui/icons-material/MicNoneOutlined";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import ClearIcon from "@mui/icons-material/Clear";
import MicIcon from "@mui/icons-material/Mic";
import MicOffIcon from "@mui/icons-material/MicOff";
import SearchIcon from "@mui/icons-material/Search";
import DeleteIcon from "@mui/icons-material/Delete";
import PushPinIcon from "@mui/icons-material/PushPin";
import PushPinOutlinedIcon from "@mui/icons-material/PushPinOutlined";
import { useSearchParams } from "react-router-dom";
import {
  createNote,
  deleteNote,
  getNote,
  listNotes,
  reindexDocument,
  searchNotes,
  updateNote,
  uploadDocument,
} from "../api";
import type { Note, NoteInput, SearchHit } from "../types";
import NoteEditor from "../components/NoteEditor";
import VoiceRecorder from "../components/VoiceRecorder";
import { useSpeechRecognition } from "../../voice/useSpeechRecognition";
import { SPEECH_LANGS, speechLangLabel, useSpeechLang } from "../../voice/speech-langs";

/** What the phone's "+" offers (top → bottom = farthest → closest to the thumb). */
const ADD_ACTIONS = [
  { key: "upload", label: "Upload file / photo", icon: <UploadFileIcon /> },
  { key: "voice", label: "Voice note", icon: <MicIcon /> },
  { key: "note", label: "Write a note", icon: <EditNoteIcon /> },
] as const;

export default function NotesPage() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md")); // same breakpoint as the tab bar
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Note | null>(null);
  const [toDelete, setToDelete] = useState<Note | null>(null);
  const [recorderOpen, setRecorderOpen] = useState(false); // 🎤 voice note
  const [addOpen, setAddOpen] = useState(false); // 📱 the "+" menu

  // 📄 document upload
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState("");

  const [reindexing, setReindexing] = useState<string | null>(null);
  async function retryIndexing(note: Note) {
    setReindexing(note._id);
    try {
      const res = await reindexDocument(note._id);
      setToast(
        res.embedded
          ? `“${note.title}” is now searchable (${res.chunks} parts)`
          : "Still couldn't index it — the AI limit may be busy. Wait a minute and retry.",
      );
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Retry failed");
    } finally {
      setReindexing(null);
    }
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError("That file is too big (max 10 MB).");
      return;
    }
    setUploading(true);
    setError("");
    try {
      const res = await uploadDocument(file);
      setToast(
        res.embedded
          ? `“${res.note.title}” added — ${res.chunks} searchable part${res.chunks === 1 ? "" : "s"}`
          : `“${res.note.title}” saved, but search indexing failed (try again later)`,
      );
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = ""; // allow picking the same file again
    }
  }

  // Search by meaning: `query` = what's typed, `activeQuery` = what we searched for.
  // Results appear WHILE you type, after a short pause (debounce) — not per keystroke,
  // because each search = 1 AI call (the question's embedding). Enter searches right away.
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState<string | null>(null);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);

  // 🎤 Search by voice: the first settled sentence goes INTO the box, then we stop listening
  // (the box then searches like typed text; fix mis-heard words and it searches again).
  // `voiceDone` ignores a 2nd sentence that can arrive after stop().
  const [speechLang, setSpeechLang] = useSpeechLang(); // remembered, shared with the AI page
  const [langMenu, setLangMenu] = useState<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const voiceDone = useRef(false);
  const speech = useSpeechRecognition((finalText) => {
    const q = finalText.trim();
    if (!q || voiceDone.current) return;
    voiceDone.current = true;
    speech.stop();
    setQuery(q);
    inputRef.current?.focus(); // ready to edit
  });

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

  // /dashboard/notes?open=<id> → open that note (e.g. tapped a [1] source chip in AI Chat)
  const [searchParams, setSearchParams] = useSearchParams();
  const openId = searchParams.get("open");
  useEffect(() => {
    if (!openId) return;
    getNote(openId)
      .then((n) => {
        setEditing(n);
        setEditorOpen(true);
      })
      .catch(() => setError("That note no longer exists."))
      .finally(() => setSearchParams({}, { replace: true }));
  }, [openId, setSearchParams]);

  const latestSearch = useRef(""); // ignore answers to older questions that arrive late
  async function runSearch(q: string) {
    latestSearch.current = q;
    setSearching(true);
    setError("");
    try {
      const res = await searchNotes(q);
      if (latestSearch.current !== q) return; // you've typed more since → drop this answer
      setHits(res.items);
      setActiveQuery(q);
    } catch (e) {
      if (latestSearch.current === q) setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      if (latestSearch.current === q) setSearching(false);
    }
  }

  // ⌨️ typing pause → search (3+ letters); empty box → back to all notes
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      latestSearch.current = "";
      setActiveQuery(null);
      setHits([]);
      setSearching(false);
      return;
    }
    if (q.length < 3 || q === activeQuery) return;
    const timer = setTimeout(() => void runSearch(q), 500);
    return () => clearTimeout(timer);
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  function submitSearch() {
    const q = query.trim();
    if (q) void runSearch(q);
    else clearSearch();
    inputRef.current?.blur(); // phones: Enter hides the keyboard so you see the results
  }

  function clearSearch() {
    setQuery("");
  }

  /** After a change, refresh whatever is on screen (search results or the full list). */
  async function refresh() {
    if (activeQuery) await runSearch(activeQuery);
    else await load();
  }

  // What the list shows: search results while searching, otherwise all notes.
  const visible: (Note | SearchHit)[] = activeQuery ? hits : notes;

  function openNew() {
    setEditing(null);
    setEditorOpen(true);
  }

  async function handleSave(input: NoteInput) {
    if (editing) await updateNote(editing._id, input);
    else await createNote(input);
    await refresh();
  }

  /**
   * Open a note in the editor. A document search hit only carries the MATCHING PART
   * as content → load the full document first, or saving would overwrite it with one part.
   */
  async function openNote(n: Note | SearchHit) {
    if ("chunkIndex" in n && n.chunkIndex !== undefined) {
      try {
        n = await getNote(n._id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not open note");
        return;
      }
    }
    setEditing(n);
    setEditorOpen(true);
  }

  async function togglePin(note: Note) {
    await updateNote(note._id, { pinned: !note.pinned });
    await refresh();
  }

  async function confirmDelete() {
    if (!toDelete) return;
    await deleteNote(toDelete._id);
    setToDelete(null);
    await refresh();
  }

  return (
    // extra bottom space on phones so the floating + never hides the last note
    <Box sx={{ maxWidth: 900, mx: "auto", pb: { xs: 10, sm: 0 } }}>
      {/* hidden file picker — on phones: Files / Drive, Photos, or the CAMERA (image/*) */}
      <input
        ref={fileInputRef}
        type="file"
        hidden
        accept=".pdf,.docx,.txt,.md,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,image/*"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />

      {/* 💻 desktop: title + buttons (📱 phones: title is in the top bar, actions in the "+") */}
      {!isMobile && (
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="h4" fontWeight={700} sx={{ fontSize: { xs: "1.75rem", sm: "2.125rem" } }}>
          Notes
        </Typography>
        <Stack direction="row" spacing={1} alignItems="center">
          <Button
            variant="outlined"
            startIcon={<UploadFileIcon />}
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? "Uploading…" : "Upload"}
          </Button>
          <Button variant="outlined" startIcon={<MicIcon />} onClick={() => setRecorderOpen(true)}>
            Record
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={openNew}>
            New
          </Button>
        </Stack>
      </Stack>
      )}

      {/* Search by meaning — full width, Enter (or the phone's "Search" key) runs it */}
      <Box
        component="form"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          submitSearch();
        }}
        sx={{ mb: 2 }}
      >
        <TextField
          fullWidth
          type="search"
          size="small"
          placeholder={
            speech.listening ? "Listening… ask your question" : "Search by meaning… e.g. what do I need to buy?"
          }
          // while listening, show the live "still guessing" words inside the box
          value={speech.listening ? speech.interim : query}
          inputRef={inputRef}
          onChange={(e) => setQuery(e.target.value)}
          slotProps={{
            htmlInput: {
              enterKeyHint: "search",
              maxLength: 500,
              readOnly: speech.listening,
              "aria-label": "Search notes by meaning",
            },
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <AutoAwesomeIcon fontSize="small" color="primary" />
                </InputAdornment>
              ),
              endAdornment: (
                <InputAdornment position="end">
                  {!speech.listening && (query || activeQuery) && (
                    <IconButton aria-label="clear search" onClick={clearSearch}>
                      <ClearIcon />
                    </IconButton>
                  )}
                  {speech.supported && (
                    <IconButton
                      aria-label={speech.listening ? "stop listening" : "search by voice"}
                      onClick={
                        speech.listening
                          ? speech.stop
                          : () => {
                              voiceDone.current = false;
                              speech.start(speechLang);
                            }
                      }
                      color={speech.listening ? "error" : "default"}
                    >
                      {speech.listening ? <MicOffIcon /> : <MicIcon />}
                    </IconButton>
                  )}
                  <IconButton
                    aria-label="search"
                    type="submit"
                    edge="end"
                    disabled={!query.trim() || speech.listening}
                  >
                    <SearchIcon />
                  </IconButton>
                </InputAdornment>
              ),
            },
          }}
          sx={{
            // hide the browser's own tiny "x" in type=search (we have a bigger one)
            "& input::-webkit-search-cancel-button": { display: "none" },
          }}
        />
      </Box>

      {/* Which language you speak — wrong language = wrong words */}
      {speech.supported && (
        <Box sx={{ mt: -1.5, mb: 1.5 }}>
          <Button
            size="small"
            color="inherit"
            onClick={(e) => setLangMenu(e.currentTarget)}
            endIcon={<ArrowDropDownIcon />}
            disabled={speech.listening}
            sx={{ color: "text.secondary", textTransform: "none", minHeight: 36 }}
          >
            🎤 I speak: {speechLangLabel(speechLang)}
          </Button>
          <Menu anchorEl={langMenu} open={!!langMenu} onClose={() => setLangMenu(null)}>
            {SPEECH_LANGS.map((l) => (
              <MenuItem
                key={l.value}
                selected={l.value === speechLang}
                onClick={() => {
                  setSpeechLang(l.value);
                  setLangMenu(null);
                }}
              >
                {l.label}
              </MenuItem>
            ))}
          </Menu>
        </Box>
      )}

      {speech.error && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {speech.error}
        </Alert>
      )}

      {activeQuery && (
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2, flexWrap: "wrap" }} useFlexGap>
          <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
            {hits.length} related note{hits.length === 1 ? "" : "s"} for “{activeQuery}”
          </Typography>
          <Button size="small" onClick={clearSearch}>
            Show all notes
          </Button>
        </Stack>
      )}

      {!activeQuery && tagFilter && (
        <Box sx={{ mb: 2 }}>
          <Chip label={`#${tagFilter}`} onDelete={() => setTagFilter(null)} color="primary" />
        </Box>
      )}

      {(loading || uploading || searching) && <LinearProgress sx={{ mb: 2 }} />}
      {uploading && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Reading and indexing your document… (scans and photos are read by AI — a few seconds per page)
        </Typography>
      )}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Stack spacing={2}>
        {visible.map((n) => (
          <Card key={n._id} variant="outlined">
            <CardActionArea
              onClick={() => void openNote(n)}
            >
              <CardContent>
                <Typography variant="h6" sx={{ wordBreak: "break-word" }}>
                  {n.pinned && "📌 "}
                  {n.title}
                </Typography>
                {n.source && (
                  <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 0.25 }}>
                    {n.source.kind === "voice" ? (
                      <MicNoneOutlinedIcon fontSize="small" color="action" />
                    ) : (
                      <DescriptionOutlinedIcon fontSize="small" color="action" />
                    )}
                    <Typography variant="caption" color="text.secondary" noWrap>
                      {n.source.ocr && "📷 Scanned · "}
                      {n.source.fileName} · {(n.source.size / 1024 / 1024).toFixed(1)} MB
                    </Typography>
                  </Stack>
                )}
                {"chunkIndex" in n && n.chunkIndex !== undefined && (
                  <Typography variant="caption" color="primary" sx={{ display: "block", mt: 0.5 }}>
                    Best match: part {n.chunkIndex + 1}
                  </Typography>
                )}
                {n.source && !n.embeddingModel && (
                  <Chip
                    size="small"
                    color="warning"
                    variant="outlined"
                    label={reindexing === n._id ? "Indexing…" : "Not searchable yet · Retry"}
                    disabled={reindexing === n._id}
                    // inside the clickable card → don't also open the editor
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      void retryIndexing(n);
                    }}
                    sx={{ mt: 1 }}
                  />
                )}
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
                  <Chip key={t} label={`#${t}`} size="small" onClick={() => {
                    clearSearch();
                    setTagFilter(t);
                  }} />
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
        {!loading && visible.length === 0 && (
          <Typography color="text.secondary">
            {activeQuery
              ? "Nothing related found. Try asking in other words."
              : tagFilter
              ? "No notes with this tag."
              : `No notes yet — tap ${isMobile ? "+" : "New"} to add one.`}
          </Typography>
        )}
      </Stack>

      {/* 📱 Phones: ONE "+" in thumb reach → springs open: Note · Voice note · Upload */}
      {isMobile && (
        <>
          <Backdrop open={addOpen} onClick={() => setAddOpen(false)} sx={{ zIndex: (t) => t.zIndex.speedDial - 1 }} />
          <SpeedDial
            ariaLabel="add"
            icon={<SpeedDialIcon />} // "+" that rotates into "✕"
            open={addOpen}
            onOpen={(_, reason) => reason === "toggle" && setAddOpen(true)}
            onClose={(_, reason) => reason !== "mouseLeave" && reason !== "blur" && setAddOpen(false)}
            sx={{
              position: "fixed",
              right: 16,
              bottom: "calc(16px + max(var(--bottom-nav, 0px), env(safe-area-inset-bottom)))",
              "& .MuiSpeedDialAction-staticTooltipLabel": {
                whiteSpace: "nowrap",
                fontWeight: 600,
                boxShadow: 2,
              },
            }}
          >
            {ADD_ACTIONS.map((a) => (
              <SpeedDialAction
                key={a.key}
                icon={a.icon}
                slotProps={{ tooltip: { open: true, title: a.label } }} // label always visible next to the icon
                onClick={() => {
                  setAddOpen(false);
                  if (a.key === "note") openNew();
                  else if (a.key === "voice") setRecorderOpen(true);
                  else fileInputRef.current?.click();
                }}
              />
            ))}
          </SpeedDial>
        </>
      )}

      <Snackbar
        open={!!toast}
        autoHideDuration={5000}
        onClose={() => setToast("")}
        message={toast}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        sx={{ bottom: { xs: "calc(88px + var(--bottom-nav, 0px)) !important", md: 24 } }} // above the + button and tab bar on phones
      />

      <VoiceRecorder
        open={recorderOpen}
        onClose={() => setRecorderOpen(false)}
        onSaved={(note, searchable) => {
          setToast(
            searchable
              ? `🎤 “${note.title}” saved`
              : `🎤 “${note.title}” saved, but search indexing failed (try again later)`,
          );
          void refresh();
        }}
      />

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
