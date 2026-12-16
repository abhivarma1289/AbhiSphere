import { useSmoothNavigate } from "../../../lib/useSmoothNavigate";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Alert,
  Backdrop,
  Portal,
  Box,
  Button,
  ButtonBase,
  Chip,
  IconButton,
  InputAdornment,
  CircularProgress,
  Snackbar,
  SpeedDial,
  SpeedDialAction,
  SpeedDialIcon,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import EditNoteIcon from "@mui/icons-material/EditNote";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import ClearIcon from "@mui/icons-material/Clear";
import MicIcon from "@mui/icons-material/Mic";
import MicNoneOutlinedIcon from "@mui/icons-material/MicNoneOutlined";
import KeyboardVoiceOutlinedIcon from "@mui/icons-material/KeyboardVoiceOutlined";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import DocumentScannerOutlinedIcon from "@mui/icons-material/DocumentScannerOutlined";
import StickyNote2OutlinedIcon from "@mui/icons-material/StickyNote2Outlined";
import PushPinIcon from "@mui/icons-material/PushPin";
import AppsIcon from "@mui/icons-material/Apps";
import TaskAltIcon from "@mui/icons-material/TaskAlt";
import TodoCheck from "../components/TodoCheck";
import { dueState, friendlyDue } from "../todoUtils";
import { listNotes, reindexDocument, searchNotes, updateNote, uploadDocument } from "../api";
import type { Note, SearchHit, VaultType } from "../types";
import VoiceRecorder from "../components/VoiceRecorder";
import TaskList from "../../tasks/components/TaskList";
import NewTaskDialog from "../../tasks/components/NewTaskDialog";
import DictationBar from "../../../components/DictationBar";
import { useDictation } from "../../voice/useDictation";
import { useSpeechLang } from "../../voice/speech-langs";
import TaskSuggestions from "../components/TaskSuggestions";
import { extractTasks, type FoundTask } from "../api";

/** ✅ One Vault: what kind of item to show */
const KINDS: { value: VaultType | null; label: string; icon: React.ReactElement }[] = [
  { value: null, label: "All", icon: <AppsIcon /> },
  { value: "note", label: "Notes", icon: <StickyNote2OutlinedIcon /> },
  { value: "task", label: "Tasks", icon: <TaskAltIcon /> },
  { value: "voice", label: "Voice", icon: <KeyboardVoiceOutlinedIcon /> },
  { value: "document", label: "Docs", icon: <DescriptionOutlinedIcon /> },
];

/** What the phone's "+" offers (top → bottom = farthest → closest to the thumb). */
const ADD_ACTIONS = [
  { key: "upload", label: "Upload file / photo", icon: <UploadFileIcon /> },
  { key: "voice", label: "Voice note", icon: <MicIcon /> },
  { key: "voicetask", label: "Voice task", icon: <KeyboardVoiceOutlinedIcon /> },
  { key: "task", label: "Add a task", icon: <TaskAltIcon /> },
  { key: "note", label: "Write a note", icon: <EditNoteIcon /> },
] as const;

function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const days = Math.round(hrs / 24);
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return new Date(iso).toLocaleDateString();
}

/** Icon + colour per kind of note, so you can tell them apart at a glance. */
function kindOf(n: Note) {
  if (n.source?.kind === "voice") return { icon: KeyboardVoiceOutlinedIcon, label: "Voice", color: "#f472b6" };
  if (n.source?.ocr) return { icon: DocumentScannerOutlinedIcon, label: "Scan", color: "#f59e0b" };
  if (n.source) return { icon: DescriptionOutlinedIcon, label: "Document", color: "#4f7bff" };
  return { icon: StickyNote2OutlinedIcon, label: "Note", color: "#10b981" };
}

/** 📝 Notes: search by meaning, filter by tag, a clean card grid. Tap a card → its own screen. */
export default function NotesPage() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md")); // same breakpoint as the tab bar
  const navigate = useSmoothNavigate(); // page changes cross-fade
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [params] = useSearchParams();
  // ✅ One Vault: All · Notes · Tasks · Voice · Docs (?type=task deep-links here)
  const [typeFilter, setTypeFilter] = useState<VaultType | null>(() => (params.get("type") as VaultType | null) ?? null);
  // ✅ "Add a task" (from the + menu, the desktop button, Home, or ?new=task)
  const [taskFormOpen, setTaskFormOpen] = useState(() => params.get("new") === "task");
  const [taskListKey, setTaskListKey] = useState(0); // bump → the task view reloads
  const [voiceTask, setVoiceTask] = useState(false); // 🎤 "Voice task" → the form opens listening
  const [recorderOpen, setRecorderOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [toast, setToast] = useState("");

  // ── load ──
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setNotes((await listNotes({ tag: tagFilter ?? undefined, type: typeFilter ?? undefined })).items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load notes");
    } finally {
      setLoading(false);
    }
  }, [tagFilter, typeFilter]);
  useEffect(() => {
    void load();
  }, [load]);

  // old links (?open=<id>, e.g. a [1] source chip in AI Chat) → the note's own screen
  const openId = params.get("open");
  useEffect(() => {
    if (openId) navigate(`/dashboard/notes/${openId}`, { replace: true });
  }, [openId, navigate]);

  // ── search by meaning: results appear after a short typing pause (each search = 1 AI call) ──
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState<string | null>(null);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const latestSearch = useRef("");
  const inputRef = useRef<HTMLInputElement>(null);

  async function runSearch(q: string) {
    latestSearch.current = q;
    setSearching(true);
    setError("");
    try {
      const res = await searchNotes(q);
      if (latestSearch.current !== q) return; // you typed more since → drop this answer
      setHits(res.items);
      setActiveQuery(q);
    } catch (e) {
      if (latestSearch.current === q) setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      if (latestSearch.current === q) setSearching(false);
    }
  }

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

  // 🎤 the app-wide dictation: waves → ✓ puts the words in the box (and it searches)
  const [speechLang] = useSpeechLang();
  const dictation = useDictation(speechLang, (text) => setQuery(text));


  // ✨ N12: after saving a voice note / upload, look for tasks inside it (suggest → you confirm)
  const [suggest, setSuggest] = useState<{ tasks: FoundTask[]; from: string } | null>(null);
  async function findTasksIn(text: string, from: string) {
    if (text.trim().length < 8) return;
    try {
      const { tasks } = await extractTasks(text);
      if (tasks.length) setSuggest({ tasks, from });
    } catch {
      /* AI busy — no suggestions this time, nothing breaks */
    }
  }

  // ── upload / retry indexing ──
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [reindexing, setReindexing] = useState<string | null>(null);

  async function refresh() {
    if (activeQuery) await runSearch(activeQuery);
    else await load();
  }

  async function handleFile(file?: File) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError("That file is too big (max 10 MB).");
      return;
    }
    setUploading(true);
    setError("");
    try {
      const res = await uploadDocument(file);
      void findTasksIn(res.note.content, `“${res.note.title}”`);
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
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function retryIndexing(note: Note) {
    setReindexing(note._id);
    try {
      const res = await reindexDocument(note._id);
      setToast(res.embedded ? `“${note.title}” is now searchable` : "Still busy — wait a minute and retry.");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Retry failed");
    } finally {
      setReindexing(null);
    }
  }

  const visible: (Note | SearchHit)[] = activeQuery ? hits : notes;
  // tags you actually use → quick filter chips. Remembered from the UNFILTERED list,
  // so picking #work doesn't make the other tags disappear (tap another to switch).
  const [allTags, setAllTags] = useState<string[]>([]);
  useEffect(() => {
    if (tagFilter === null && typeFilter === null && !loading) setAllTags([...new Set(notes.flatMap((n) => n.tags))].slice(0, 15));
  }, [notes, tagFilter, typeFilter, loading]);
  const openNote = (n: Note) => navigate(`/dashboard/notes/${n._id}`);

  /** ✓ tick a task right on its card — instant on screen, then saved */
  async function toggleTodo(n: Note) {
    const done = !n.todo?.done;
    const flip = (list: Note[]) => list.map((x) => (x._id === n._id && x.todo ? { ...x, todo: { ...x.todo, done } } : x));
    setNotes((l) => flip(l));
    setHits((l) => flip(l) as SearchHit[]);
    try {
      await updateNote(n._id, { todo: { done } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't update the task");
      void refresh();
    }
  }
  const openNew = () => navigate("/dashboard/notes/new");

  return (
    <Box sx={{ maxWidth: 1100, mx: "auto", pb: { xs: 10, md: 2 } }}>
      <input
        ref={fileInputRef}
        type="file"
        hidden
        accept=".pdf,.docx,.txt,.md,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,image/*"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />

      {/* 💻 desktop: title + actions (📱 phones: title in the top bar, actions in the "+") */}
      {!isMobile && (
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2.5 }}>
          <Typography variant="h4" sx={{ flex: 1 }}>
            Notes
          </Typography>
          <Button variant="outlined" startIcon={<UploadFileIcon />} onClick={() => fileInputRef.current?.click()} disabled={uploading}>
            {uploading ? "Uploading…" : "Upload"}
          </Button>
          <Button variant="outlined" startIcon={<MicNoneOutlinedIcon />} onClick={() => setRecorderOpen(true)}>
            Record
          </Button>
          <Button
            variant="outlined"
            startIcon={<TaskAltIcon />}
            onClick={() => {
              setVoiceTask(false);
              setTaskFormOpen(true);
            }}
          >
            New task
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={openNew}>
            New note
          </Button>
        </Stack>
      )}

      {/* search — a pill; the mic turns it into the app-wide waves bar */}
      <Box sx={{ mb: 1.5 }}>
        {dictation.active ? (
          <DictationBar talking={dictation.talking} onCancel={dictation.cancel} onDone={dictation.done} />
        ) : (
          <TextField
            fullWidth
            type="search"
            placeholder="Search your notes by meaning…"
            value={query}
            inputRef={inputRef}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (query.trim()) void runSearch(query.trim());
                inputRef.current?.blur(); // phones: hide the keyboard to see results
              }
            }}
            slotProps={{
              htmlInput: { enterKeyHint: "search", maxLength: 500, "aria-label": "Search notes by meaning" },
              input: {
                sx: { borderRadius: 999, pl: 2, pr: 0.75, minHeight: 52 },
                startAdornment: (
                  <InputAdornment position="start">
                    <AutoAwesomeIcon fontSize="small" sx={{ color: "primary.main" }} />
                  </InputAdornment>
                ),
                endAdornment: (
                  <InputAdornment position="end">
                    {searching && <CircularProgress size={18} sx={{ mr: 1 }} />}
                    {query && (
                      <IconButton aria-label="clear search" onClick={() => setQuery("")}>
                        <ClearIcon />
                      </IconButton>
                    )}
                    {dictation.supported && (
                      <IconButton aria-label="search by voice" onClick={dictation.start}>
                        <MicNoneOutlinedIcon />
                      </IconButton>
                    )}
                  </InputAdornment>
                ),
              },
            }}
            sx={{ "& input::-webkit-search-cancel-button": { display: "none" } }}
          />
        )}
      </Box>

      {/* filters: what kind (All · Notes · Tasks · Voice · Docs), then your tags — or the search summary */}
      {activeQuery ? (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2, px: 1 }}>
          {hits.length} related item{hits.length === 1 ? "" : "s"} for “{activeQuery}”
        </Typography>
      ) : (
        <Stack spacing={1} sx={{ mb: 2 }}>
          <Stack direction="row" spacing={1} sx={{ overflowX: "auto", pb: 0.5, scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } }}>
            {KINDS.map((k) => (
              <Chip
                key={k.label}
                icon={k.icon}
                label={k.label}
                color={typeFilter === k.value ? "primary" : "default"}
                variant={typeFilter === k.value ? "filled" : "outlined"}
                onClick={() => setTypeFilter(k.value)}
                sx={{ flexShrink: 0 }}
              />
            ))}
          </Stack>
          {allTags.length > 0 && (
            <Stack direction="row" spacing={1} sx={{ overflowX: "auto", pb: 0.5, scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } }}>
              {allTags.map((t) => (
                <Chip
                  key={t}
                  size="small"
                  label={`#${t}`}
                  color={tagFilter === t ? "primary" : "default"}
                  variant={tagFilter === t ? "filled" : "outlined"}
                  onClick={() => setTagFilter(tagFilter === t ? null : t)}
                  sx={{ flexShrink: 0 }}
                />
              ))}
            </Stack>
          )}
        </Stack>
      )}

      {/* first load: soft placeholder cards (no loading line — it disturbs the page transition) */}
      {loading && notes.length === 0 && (
        <Box sx={{ columnCount: { xs: 1, sm: 2, lg: 3 }, columnGap: 1.5 }}>
          {[96, 140, 110, 128].map((h, i) => (
            <Box key={i} sx={{ height: h, mb: 1.5, borderRadius: 5, bgcolor: "surface.main", opacity: 0.55, breakInside: "avoid" }} />
          ))}
        </Box>
      )}
      {uploading && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2, px: 1 }}>
          Reading your file… scans and photos are read by AI (a few seconds per page)
        </Typography>
      )}
      {(error || dictation.error) && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError("")}>
          {error || dictation.error}
        </Alert>
      )}

      {/* ✅ Tasks picked → the task view (✓, Today/Upcoming/Overdue, Completed) */}
      {typeFilter === "task" && !activeQuery ? (
        <TaskList
          key={taskListKey}
          onNewTask={() => {
            setVoiceTask(false);
            setTaskFormOpen(true);
          }}
        />
      ) : (
      <>
      {/* the cards — a masonry grid: 1 column on phones, 2–3 on bigger screens */}
      <Box sx={{ columnCount: { xs: 1, sm: 2, lg: 3 }, columnGap: 1.5 }}>
        {visible.map((n, ni) => {
          const kind = kindOf(n);
          const hit = "chunkIndex" in n && n.chunkIndex !== undefined ? n.chunkIndex : null;
          return (
            <ButtonBase
              key={n._id}
              onClick={() => openNote(n)}
              sx={{
                display: "block",
                width: "100%",
                breakInside: "avoid",
                // ✨ cards appear in a gentle wave (first 12 only — the rest are below the fold)
                animation: `cardIn .8s cubic-bezier(.22,1,.36,1) ${200 + Math.min(ni, 12) * 60}ms backwards`,
                "@keyframes cardIn": {
                  from: { opacity: 0, transform: "translateY(14px) scale(.98)" },
                  to: { opacity: 1, transform: "none" },
                },
                "html[data-motion='reduced'] &": { animation: "none" },
                mb: 1.5,
                textAlign: "left",
                bgcolor: "surface.main",
                borderRadius: 5,
                p: 2,
                transition: "background-color .2s, transform .15s",
                "&:hover": { bgcolor: "surface.high" },
                "&:active": { transform: "scale(.985)" },
              }}
            >
              {/* top: kind (or ✓ for a task) · pinned */}
              <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                {n.todo ? (
                  <TodoCheck done={n.todo.done} priority={n.todo.priority} onToggle={() => void toggleTodo(n)} size={26} />
                ) : (
                <Box
                  sx={{
                    width: 28,
                    height: 28,
                    borderRadius: 2,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    bgcolor: `${kind.color}22`,
                  }}
                >
                  <kind.icon sx={{ fontSize: 17, color: kind.color }} />
                </Box>
                )}
                <Typography
                  variant="caption"
                  sx={{
                    flex: 1,
                    fontWeight: 500,
                    color: n.todo && !n.todo.done && dueState(n) === "overdue" ? "error.main" : n.todo && !n.todo.done && dueState(n) === "today" ? "primary.main" : "text.secondary",
                  }}
                >
                  {n.todo ? (n.todo.dueAt ? friendlyDue(n.todo.dueAt) : n.todo.done ? "Done" : "Task") : kind.label}
                  {n.source && ` · ${(n.source.size / 1024 / 1024).toFixed(1)} MB`}
                </Typography>
                {n.pinned && <PushPinIcon sx={{ fontSize: 16, color: "text.secondary" }} />}
              </Stack>

              <Typography
                sx={{
                  fontWeight: 600,
                  fontSize: 16,
                  lineHeight: 1.35,
                  overflowWrap: "anywhere",
                  textDecoration: n.todo?.done ? "line-through" : "none",
                  color: n.todo?.done ? "text.secondary" : "text.primary",
                }}
              >
                {n.title}
              </Typography>

              {hit !== null && (
                <Typography variant="caption" sx={{ display: "block", mt: 0.5, color: "primary.main", fontWeight: 500 }}>
                  Best match: part {hit + 1}
                </Typography>
              )}
              {n.content && (
                <Typography
                  sx={{
                    mt: 0.75,
                    fontSize: 14,
                    lineHeight: 1.55,
                    color: "text.secondary",
                    whiteSpace: "pre-wrap",
                    overflowWrap: "anywhere",
                    display: "-webkit-box",
                    WebkitLineClamp: 5,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                  }}
                >
                  {n.content}
                </Typography>
              )}

              {/* bottom: tags · time */}
              <Stack direction="row" alignItems="center" flexWrap="wrap" gap={0.75} sx={{ mt: 1.5 }}>
                {n.tags.slice(0, 3).map((t) => (
                  <Box key={t} component="span" sx={{ fontSize: 12, px: 1, py: 0.25, borderRadius: 2, bgcolor: "background.default", color: "text.secondary" }}>
                    #{t}
                  </Box>
                ))}
                <Box sx={{ flex: 1 }} />
                <Typography variant="caption" color="text.secondary">
                  {timeAgo(n.updatedAt)}
                </Typography>
              </Stack>

              {n.source && !n.embeddingModel && (
                <Chip
                  size="small"
                  color="warning"
                  variant="outlined"
                  label={reindexing === n._id ? "Indexing…" : "Not searchable yet · Retry"}
                  disabled={reindexing === n._id}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    void retryIndexing(n);
                  }}
                  sx={{ mt: 1.25 }}
                />
              )}
            </ButtonBase>
          );
        })}
      </Box>

      </>
      )}

      {typeFilter !== "task" && !loading && visible.length === 0 && (
        <Stack alignItems="center" spacing={1} sx={{ py: 8, color: "text.secondary", textAlign: "center" }}>
          <StickyNote2OutlinedIcon sx={{ fontSize: 48, opacity: 0.4 }} />
          <Typography>
            {activeQuery
              ? "Nothing related found. Try asking in other words."
              : tagFilter
                ? "No notes with this tag."
                : `No notes yet — tap ${isMobile ? "+" : "New note"} to add one.`}
          </Typography>
        </Stack>
      )}

      {/* 📱 one "+" → Write a note · Voice note · Upload */}
      {isMobile && (
        // Portal = rendered at the end of <body>, outside the animated page → never jumps
        <Portal>
          <Backdrop open={addOpen} onClick={() => setAddOpen(false)} sx={{ zIndex: (t) => t.zIndex.speedDial - 1 }} />
          <SpeedDial
            ariaLabel="add"
            icon={<SpeedDialIcon />}
            open={addOpen}
            onOpen={(_, reason) => reason === "toggle" && setAddOpen(true)}
            onClose={(_, reason) => reason !== "mouseLeave" && reason !== "blur" && setAddOpen(false)}
            sx={{
              position: "fixed",
              right: 16,
              bottom: "calc(16px + max(var(--bottom-nav, 0px), env(safe-area-inset-bottom)))",
              "& .MuiSpeedDialAction-staticTooltipLabel": { whiteSpace: "nowrap", fontWeight: 600, boxShadow: 2 },
            }}
          >
            {ADD_ACTIONS.map((a) => (
              <SpeedDialAction
                key={a.key}
                icon={a.icon}
                slotProps={{ tooltip: { open: true, title: a.label } }}
                onClick={() => {
                  setAddOpen(false);
                  if (a.key === "note") openNew();
                  else if (a.key === "task") {
                    setVoiceTask(false);
                    setTaskFormOpen(true);
                  } else if (a.key === "voicetask") {
                    setVoiceTask(true);
                    setTaskFormOpen(true);
                  }
                  else if (a.key === "voice") setRecorderOpen(true);
                  else fileInputRef.current?.click();
                }}
              />
            ))}
          </SpeedDial>
        </Portal>
      )}

      <NewTaskDialog
        open={taskFormOpen}
        voice={voiceTask}
        onClose={() => setTaskFormOpen(false)}
        onCreated={() => {
          setToast("✓ Task added");
          setTaskListKey((k) => k + 1);
          void refresh();
        }}
      />

      <VoiceRecorder
        open={recorderOpen}
        onClose={() => setRecorderOpen(false)}
        onSaved={(note, searchable) => {
          void findTasksIn(note.content, "your voice note");
          setToast(searchable ? `🎤 “${note.title}” saved` : `🎤 “${note.title}” saved, but search indexing failed`);
          void refresh();
        }}
      />
      <TaskSuggestions
        tasks={suggest?.tasks ?? null}
        from={suggest?.from ?? ""}
        onClose={() => setSuggest(null)}
        onAdded={(n) => {
          setToast(`✓ ${n} task${n === 1 ? "" : "s"} added`);
          setTaskListKey((k) => k + 1);
          void refresh();
        }}
      />

      <Snackbar
        open={!!toast}
        autoHideDuration={5000}
        onClose={() => setToast("")}
        message={toast}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        sx={{ bottom: { xs: "calc(88px + var(--bottom-nav, 0px)) !important", md: 24 } }}
      />
    </Box>
  );
}
