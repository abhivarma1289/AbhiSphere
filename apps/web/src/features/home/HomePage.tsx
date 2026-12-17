import { useSmoothNavigate } from "../../lib/useSmoothNavigate";
import { useEffect, useRef, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
  Box,
  ButtonBase,
  IconButton,
  LinearProgress,
  Snackbar,
  Stack,
  Typography,
} from "@mui/material";
import { getAuth } from "firebase/auth";
import MicNoneOutlinedIcon from "@mui/icons-material/MicNoneOutlined";
import GraphicEqIcon from "@mui/icons-material/GraphicEq";
import KeyboardVoiceOutlinedIcon from "@mui/icons-material/KeyboardVoiceOutlined";
import DocumentScannerOutlinedIcon from "@mui/icons-material/DocumentScannerOutlined";
import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import AddTaskOutlinedIcon from "@mui/icons-material/AddTaskOutlined";
import StickyNote2OutlinedIcon from "@mui/icons-material/StickyNote2Outlined";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import EventNoteOutlinedIcon from "@mui/icons-material/EventNoteOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import LockPersonOutlinedIcon from "@mui/icons-material/LockPersonOutlined";
import TranslateOutlinedIcon from "@mui/icons-material/TranslateOutlined";
import { listNotes, updateNote, uploadDocument } from "../notes/api";
import TodoCheck from "../notes/components/TodoCheck";
import { dueState, endOfToday, friendlyDue } from "../notes/todoUtils";
import type { Note } from "../notes/types";
import VoiceRecorder from "../notes/components/VoiceRecorder";
import { APP_NAME } from "../../config/brand";
import { firstNameOf } from "../../lib/userName";
import { launchLiveVoice } from "../voice/live/voice-launcher";
import TaskSuggestions from "../notes/components/TaskSuggestions";
import { extractTasks, type FoundTask } from "../notes/api";

/** Quick actions — the things you do most, one tap away. */
const QUICK = [
  { key: "voice", label: "Record a voice note", icon: KeyboardVoiceOutlinedIcon, color: "#f472b6" },
  { key: "scan", label: "Scan a bill or document", icon: DocumentScannerOutlinedIcon, color: "#4f7bff" },
  { key: "ask", label: "Ask about my notes", icon: AutoAwesomeOutlinedIcon, color: "#8b5cf6" },
  { key: "task", label: "Add a task", icon: AddTaskOutlinedIcon, color: "#10b981" },
] as const;

const MORE = [
  { to: "/dashboard/ai", label: "AI Tools", hint: "Summarize, translate, rewrite", icon: TranslateOutlinedIcon },
  { to: "/dashboard/meetings", label: "Meetings", hint: "Coming soon", icon: EventNoteOutlinedIcon },
  { to: "/dashboard/expenses", label: "Expenses", hint: "Spent · received · saved", icon: ReceiptLongOutlinedIcon },
  { to: "/dashboard/vault", label: "Vault", hint: "ID cards, certificates — encrypted", icon: LockPersonOutlinedIcon },
];

function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const days = Math.round(hrs / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** 🏠 Home: a friendly greeting, one "Ask" bar, quick actions and your latest notes. */
export default function HomePage() {
  const navigate = useSmoothNavigate(); // page changes cross-fade
  const user = getAuth().currentUser;
  const first = firstNameOf(user); // Google name, or from the email

  const [recent, setRecent] = useState<Note[] | null>(null);
  const [recorderOpen, setRecorderOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  // ✅ Today: open tasks due today + anything overdue
  const [today, setToday] = useState<Note[] | null>(null);
  async function loadToday() {
    try {
      const res = await listNotes({ type: "task", done: false, dueBefore: endOfToday().toISOString(), limit: 20 });
      setToday(res.items);
    } catch {
      setToday([]);
    }
  }
  useEffect(() => {
    void loadToday();
  }, []);
  async function tick(n: Note) {
    // tick → it shows as done for a moment, then leaves the list
    setToday((l) => l?.map((x) => (x._id === n._id && x.todo ? { ...x, todo: { ...x.todo, done: true } } : x)) ?? null);
    try {
      await updateNote(n._id, { todo: { done: true } });
      setTimeout(() => setToday((l) => l?.filter((x) => x._id !== n._id) ?? null), 700);
    } catch {
      void loadToday();
    }
  }

  async function loadRecent() {
    try {
      const res = await listNotes();
      setRecent(res.items.slice(0, 4));
    } catch {
      setRecent([]);
    }
  }
  useEffect(() => {
    void loadRecent();
  }, []);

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

  async function onFile(file?: File) {
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadDocument(file);
      setToast(`“${res.note.title}” added to your notes`);
      void findTasksIn(res.note.content, `“${res.note.title}”`);
      void loadRecent();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function quick(key: (typeof QUICK)[number]["key"]) {
    if (key === "voice") setRecorderOpen(true);
    else if (key === "scan") fileRef.current?.click(); // phones: camera / photos / files
    else if (key === "ask") navigate("/dashboard/chat?notes=1");
    else navigate("/dashboard/notes?type=task&new=task");
  }

  // ✨ landing animation — once per visit (not every time you come back to Home)
  const [intro] = useState(() => {
    try {
      return !sessionStorage.getItem("aura.homeIntro");
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem("aura.homeIntro", "1");
    } catch {
      /* fine */
    }
  }, []);
  /** step 0, 1, 2… → each part rises in a little after the previous one (a "stagger") */
  const enter = (step: number) =>
    intro
      ? {
          // "backwards" = hidden while waiting, then normal styles (so :active/:hover still work)
          animation: `homeIn .9s cubic-bezier(.22,1,.36,1) ${150 + step * 80}ms backwards`,
          "@keyframes homeIn": {
            from: { opacity: 0, transform: "translateY(16px)" },
            to: { opacity: 1, transform: "none" },
          },
          "html[data-motion='reduced'] &": { animation: "none" },
        }
      : {};

  return (
    <Box sx={{ maxWidth: 760, mx: "auto", pt: { xs: 1, md: 3 } }}>
      {/* greeting */}
      <Typography
        component="h1"
        sx={{ fontSize: { xs: 34, md: 44 }, fontWeight: 600, letterSpacing: "-0.03em", lineHeight: 1.15, ...enter(0) }}
      >
        <Box
          component="span"
          sx={{
            background: (t) => t.palette.brand.gradient,
            backgroundSize: "200% 100%",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            // the gradient sweeps across the greeting once
            animation: intro ? "greetSweep 1.8s cubic-bezier(.2,.8,.2,1) both" : "none",
            "@keyframes greetSweep": { from: { backgroundPosition: "100% 0" }, to: { backgroundPosition: "0% 0" } },
          }}
        >
          {first ? `Hello, ${first}` : "Hello"}
        </Box>
      </Typography>
      <Typography
        sx={{ fontSize: { xs: 34, md: 44 }, fontWeight: 600, letterSpacing: "-0.03em", lineHeight: 1.15, color: "text.disabled", ...enter(1) }}
      >
        What's on your mind?
      </Typography>

      {/* Ask bar → AI Chat */}
      <Stack
        direction="row"
        alignItems="center"
        sx={{ mt: 3, bgcolor: "surface.main", borderRadius: 999, pl: 2.5, pr: 0.75, py: 0.75, gap: 0.5, ...enter(2) }}
      >
        <ButtonBase
          onClick={() => navigate("/dashboard/chat")}
          sx={{ flex: 1, justifyContent: "flex-start", py: 1.25, color: "text.secondary", fontSize: 16, borderRadius: 999 }}
        >
          Ask {APP_NAME}
        </ButtonBase>
        <IconButton aria-label="dictate a question" onClick={() => navigate("/dashboard/chat?dictate=1")}>
          <MicNoneOutlinedIcon />
        </IconButton>
        <IconButton
          aria-label="voice conversation"
          onClick={() => launchLiveVoice()} // ✨ Siri-style, right here — no page change
          sx={{ width: 44, height: 44, bgcolor: "text.primary", color: "background.default", "&:hover": { bgcolor: "text.secondary" } }}
        >
          <GraphicEqIcon />
        </IconButton>
      </Stack>

      {/* quick actions — swipe sideways on phones */}
      <Box
        sx={{
          display: "grid",
          gridAutoFlow: { xs: "column", sm: "initial" },
          gridAutoColumns: { xs: "42%", sm: "initial" },
          gridTemplateColumns: { sm: "repeat(4, 1fr)" },
          gap: 1.25,
          mt: 2.5,
          mx: { xs: -1.5, sm: 0 },
          px: { xs: 1.5, sm: 0 },
          overflowX: { xs: "auto", sm: "visible" },
          scrollSnapType: "x mandatory",
          scrollbarWidth: "none",
          "&::-webkit-scrollbar": { display: "none" },
        }}
      >
        {QUICK.map((q, qi) => (
          <ButtonBase
            key={q.key}
            onClick={() => quick(q.key)}
            disabled={q.key === "scan" && uploading}
            sx={{
              scrollSnapAlign: "start",
              height: 120,
              borderRadius: 5,
              bgcolor: "surface.main",
              p: 1.75,
              flexDirection: "column",
              alignItems: "stretch",
              justifyContent: "space-between",
              textAlign: "left",
              transition: "transform .15s, background-color .2s",
              "&:active": { transform: "scale(.97)" },
              "&:hover": { bgcolor: "surface.high" },
              ...enter(3 + qi),
            }}
          >
            <Typography sx={{ fontSize: 14, fontWeight: 500, lineHeight: 1.3 }}>{q.label}</Typography>
            <Box
              sx={{
                alignSelf: "flex-end",
                width: 36,
                height: 36,
                borderRadius: "50%",
                bgcolor: "background.default",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <q.icon sx={{ fontSize: 20, color: q.color }} />
            </Box>
          </ButtonBase>
        ))}
      </Box>
      {uploading && <LinearProgress sx={{ mt: 1.5 }} />}

      {/* ✅ today */}
      <Stack direction="row" alignItems="center" sx={{ mt: 4, mb: 1.25, px: 0.5, ...enter(7) }}>
        <Typography sx={{ flex: 1, fontWeight: 600, fontSize: 15 }}>Today</Typography>
        <ButtonBase component={RouterLink} viewTransition to="/dashboard/notes?type=task" sx={{ fontSize: 13, color: "primary.main", borderRadius: 2, px: 1, py: 0.5 }}>
          All tasks
        </ButtonBase>
      </Stack>
      <Stack spacing={1} sx={enter(8)}>
        {today === null && <Box sx={{ height: 56, borderRadius: 4, bgcolor: "surface.main", opacity: 0.55 }} />}
        {today?.length === 0 && (
          <Typography color="text.secondary" sx={{ px: 0.5, fontSize: 14 }}>
            Nothing due today 🎉
          </Typography>
        )}
        {today?.map((n) => {
          const overdue = dueState(n) === "overdue";
          return (
            <Stack
              key={n._id}
              direction="row"
              alignItems="center"
              spacing={1.5}
              onClick={() => navigate(`/dashboard/notes/${n._id}`)}
              sx={{
                cursor: "pointer",
                borderRadius: 4,
                bgcolor: "surface.main",
                px: 1.5,
                py: 1.25,
                opacity: n.todo?.done ? 0.5 : 1,
                transition: "opacity .4s, background-color .2s",
                "&:hover": { bgcolor: "surface.high" },
              }}
            >
              <TodoCheck done={!!n.todo?.done} priority={n.todo?.priority} onToggle={() => void tick(n)} size={28} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography noWrap sx={{ fontSize: 15, fontWeight: 500, textDecoration: n.todo?.done ? "line-through" : "none" }}>
                  {n.title}
                </Typography>
                {n.todo?.dueAt && (
                  <Typography sx={{ fontSize: 12.5, fontWeight: 500, color: overdue ? "error.main" : "primary.main" }}>
                    {overdue ? "Overdue · " : ""}
                    {friendlyDue(n.todo.dueAt)}
                  </Typography>
                )}
              </Box>
            </Stack>
          );
        })}
      </Stack>

      {/* recent notes */}
      <Stack direction="row" alignItems="center" sx={{ mt: 4, mb: 1.25, px: 0.5, ...enter(9) }}>
        <Typography sx={{ flex: 1, fontWeight: 600, fontSize: 15 }}>Recent</Typography>
        <ButtonBase component={RouterLink}
 viewTransition to="/dashboard/notes" sx={{ fontSize: 13, color: "primary.main", borderRadius: 2, px: 1, py: 0.5 }}>
          See all
        </ButtonBase>
      </Stack>
      <Stack spacing={1}>
        {recent === null &&
          [0, 1, 2].map((i) => <Box key={i} sx={{ height: 64, borderRadius: 4, bgcolor: "surface.main", opacity: 0.6 }} />)}
        {recent?.length === 0 && (
          <Typography color="text.secondary" sx={{ px: 0.5, fontSize: 14 }}>
            Nothing yet — record a voice note or scan a bill to get started.
          </Typography>
        )}
        {recent?.map((n, ri) => {
          const Icon = n.source?.kind === "voice" ? KeyboardVoiceOutlinedIcon : n.source ? DescriptionOutlinedIcon : StickyNote2OutlinedIcon;
          return (
            <ButtonBase
              key={n._id}
              onClick={() => navigate(`/dashboard/notes/${n._id}`)}
              sx={{ borderRadius: 4, bgcolor: "surface.main", px: 1.75, py: 1.5, gap: 1.5, justifyContent: "flex-start", textAlign: "left", "&:hover": { bgcolor: "surface.high" }, ...enter(10 + ri) }}
            >
              <Box sx={{ width: 38, height: 38, flexShrink: 0, borderRadius: 3, bgcolor: "surface.high", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Icon sx={{ fontSize: 20, color: "text.secondary" }} />
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography noWrap sx={{ fontSize: 15, fontWeight: 500 }}>
                  {n.title}
                </Typography>
                <Typography noWrap sx={{ fontSize: 13, color: "text.secondary" }}>
                  {timeAgo(n.updatedAt)} · {n.content.replace(/\s+/g, " ").slice(0, 80) || "Empty note"}
                </Typography>
              </Box>
            </ButtonBase>
          );
        })}
      </Stack>

      {/* more */}
      <Typography sx={{ mt: 4, mb: 1.25, px: 0.5, fontWeight: 600, fontSize: 15, ...enter(14) }}>More</Typography>
      <Stack sx={{ bgcolor: "surface.main", borderRadius: 5, overflow: "hidden", mb: 2, ...enter(15) }}>
        {MORE.map((m, i) => (
          <ButtonBase
            key={m.to}
            component={RouterLink}
 viewTransition
            to={m.to}
            sx={{ px: 2, py: 1.5, gap: 1.5, justifyContent: "flex-start", borderTop: i ? 1 : 0, borderColor: "divider", "&:hover": { bgcolor: "surface.high" } }}
          >
            <m.icon sx={{ color: "text.secondary" }} />
            <Box sx={{ flex: 1, textAlign: "left" }}>
              <Typography sx={{ fontSize: 15, fontWeight: 500 }}>{m.label}</Typography>
              <Typography sx={{ fontSize: 12, color: "text.secondary" }}>{m.hint}</Typography>
            </Box>
            <ChevronRightIcon sx={{ color: "text.disabled" }} />
          </ButtonBase>
        ))}
      </Stack>

      <input
        ref={fileRef}
        type="file"
        hidden
        accept=".pdf,.docx,.txt,.md,.jpg,.jpeg,.png,.webp,.heic,.heif,image/*,application/pdf"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      <VoiceRecorder
        open={recorderOpen}
        onClose={() => setRecorderOpen(false)}
        onSaved={(note) => {
          void findTasksIn(note.content, "your voice note");
          setToast(`🎤 “${note.title}” saved`);
          void loadRecent();
        }}
      />
      <TaskSuggestions
        tasks={suggest?.tasks ?? null}
        from={suggest?.from ?? ""}
        onClose={() => setSuggest(null)}
        onAdded={(n) => {
          setToast(`✓ ${n} task${n === 1 ? "" : "s"} added`);
          void loadToday();
        }}
      />

      <Snackbar
        open={!!toast}
        autoHideDuration={4000}
        onClose={() => setToast("")}
        message={toast}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        sx={{ bottom: { xs: "calc(16px + var(--bottom-nav, 0px)) !important", md: 24 } }}
      />
    </Box>
  );
}
