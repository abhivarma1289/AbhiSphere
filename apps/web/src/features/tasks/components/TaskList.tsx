import { useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputBase,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EventOutlinedIcon from "@mui/icons-material/EventOutlined";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import TaskAltIcon from "@mui/icons-material/TaskAlt";
import TuneIcon from "@mui/icons-material/Tune";
import { useVaultTasks } from "../../notes/useVaultTasks";
import TodoCheck from "../../notes/components/TodoCheck";
import { doneLabel, dueState, friendlyDue, PRIORITY_COLOR } from "../../notes/todoUtils";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import { DONE_COLOR } from "../../notes/components/TodoCheck";
import type { Note } from "../../notes/types";
import { useSmoothNavigate } from "../../../lib/useSmoothNavigate";

type Filter = "all" | "today" | "upcoming" | "overdue";

/**
 * ✅ The task view (shown in Notes when the "Tasks" filter is on):
 * tap the circle to complete · Today/Upcoming/Overdue · quick add · completed tucked away.
 */
export default function TaskList({ onNewTask }: { onNewTask: () => void }) {
  const { tasks, error, pendingImport, add, toggle, remove, importOld } = useVaultTasks();
  const navigate = useSmoothNavigate();
  const loading = tasks === null;
  const [importing, setImporting] = useState(false);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const [filter, setFilter] = useState<Filter>("all");
  const [showDone, setShowDone] = useState(false);
  const [quick, setQuick] = useState("");
  const [toDelete, setToDelete] = useState<Note | null>(null);
  // ✅ just ticked: the row stays a moment SHOWING the tick, then slides into "Completed"
  const [settling, setSettling] = useState<Set<string>>(new Set());
  const timers = useRef<Record<string, number>>({});

  function tick(t: Note) {
    const id = t._id;
    if (t.todo?.done) return void toggle(t); // un-tick → back right away
    if (timers.current[id]) {
      // tapped again while settling → cancel
      clearTimeout(timers.current[id]);
      delete timers.current[id];
      setSettling((s) => new Set([...s].filter((x) => x !== id)));
      return;
    }
    setSettling((s) => new Set(s).add(id));
    timers.current[id] = window.setTimeout(() => {
      delete timers.current[id];
      setSettling((s) => new Set([...s].filter((x) => x !== id)));
      void toggle(t);
    }, 750);
  }

  const items = useMemo(() => tasks ?? [], [tasks]);
  const open = items.filter((t) => !t.todo?.done);
  const done = items.filter((t) => t.todo?.done);
  const counts = {
    all: open.length,
    today: open.filter((t) => dueState(t) === "today").length,
    upcoming: open.filter((t) => dueState(t) === "upcoming").length,
    overdue: open.filter((t) => dueState(t) === "overdue").length,
  };
  const shown = open
    .filter((t) => filter === "all" || dueState(t) === filter)
    // overdue first, then by due time, undated last
    .sort((a, b) => (a.todo?.dueAt ? Date.parse(a.todo.dueAt) : Infinity) - (b.todo?.dueAt ? Date.parse(b.todo.dueAt) : Infinity));

  async function quickAdd() {
    const title = quick.trim();
    if (!title) return;
    setQuick("");
    await add({ title });
  }

  const row = (t: Note, i: number) => {
    const isDone = !!t.todo?.done || settling.has(t._id);
    const leaving = settling.has(t._id);
    const state = dueState(t);
    const priority = t.todo?.priority ?? "medium";
    return (
      <Stack
        key={t._id}
        direction="row"
        alignItems="flex-start"
        spacing={1.5}
        onClick={() => navigate(`/dashboard/notes/${t._id}`)} // a task IS a note → open it
        sx={{
          cursor: "pointer",
          bgcolor: isDone ? "transparent" : "surface.main",
          border: 1,
          borderColor: isDone ? "divider" : "transparent",
          borderRadius: 4,
          px: 1.5,
          py: 1.25,
          transition: "background-color .3s, border-color .3s, opacity .4s, transform .4s",
          opacity: leaving ? 0.85 : isDone ? 0.7 : 1,
          "&:hover": { bgcolor: "surface.high" },
          "&:hover .row-delete": { opacity: 1 },
          animation: `taskIn .8s cubic-bezier(.22,1,.36,1) ${200 + Math.min(i, 12) * 60}ms backwards`,
          "@keyframes taskIn": { from: { opacity: 0, transform: "translateY(10px)" }, to: { opacity: 1, transform: "none" } },
          "html[data-motion='reduced'] &": { animation: "none" },
        }}
      >
        <Box sx={{ pt: 0.25 }}>
          <TodoCheck done={isDone} priority={priority} onToggle={() => tick(t)} />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0, pt: 0.5 }}>
          <Typography
            sx={{
              fontSize: 15.5,
              fontWeight: 500,
              lineHeight: 1.35,
              overflowWrap: "anywhere",
              textDecoration: isDone ? "line-through" : "none",
              textDecorationThickness: "1.5px",
              color: isDone ? "text.secondary" : "text.primary",
              transition: "color .3s",
            }}
          >
            {t.title}
          </Typography>
          {isDone && (
            <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 0.5, color: DONE_COLOR, fontSize: 12.5, fontWeight: 600 }}>
              <CheckCircleRoundedIcon sx={{ fontSize: 15 }} />
              <span>{leaving ? "Done!" : doneLabel(t.todo?.doneAt)}</span>
            </Stack>
          )}
          {t.content && !isDone && (
            <Typography sx={{ fontSize: 13.5, color: "text.secondary", mt: 0.25, overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
              {t.content}
            </Typography>
          )}
          {!isDone && (t.todo?.dueAt || priority === "high") && (
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 0.75 }}>
              {t.todo?.dueAt && (
                <Stack
                  direction="row"
                  spacing={0.5}
                  alignItems="center"
                  sx={{ fontSize: 12.5, color: !isDone && state === "overdue" ? "error.main" : !isDone && state === "today" ? "primary.main" : "text.secondary", fontWeight: 500 }}
                >
                  <EventOutlinedIcon sx={{ fontSize: 15 }} />
                  <span>{friendlyDue(t.todo.dueAt)}</span>
                </Stack>
              )}
              {priority === "high" && <Typography sx={{ fontSize: 12.5, color: PRIORITY_COLOR.high, fontWeight: 600 }}>High priority</Typography>}
            </Stack>
          )}
        </Box>
        <Tooltip title="Delete">
          <IconButton
            className="row-delete"
            aria-label="delete task"
            onClick={(e) => {
              e.stopPropagation();
              setToDelete(t);
            }}
            sx={{ opacity: { xs: 1, md: 0 }, transition: "opacity .2s", color: "text.secondary" }}
          >
            <DeleteOutlineIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>
    );
  };

  return (
    <Box sx={{ maxWidth: 760, mx: "auto" }}>
      {/* 💻 quick add — type and press Enter; ⚙ for date / priority */}
      {!isMobile && (
        <Stack direction="row" alignItems="center" sx={{ bgcolor: "surface.main", borderRadius: 999, pl: 2, pr: 0.75, py: 0.5, mb: 2 }}>
          <AddIcon sx={{ color: "text.secondary", mr: 1 }} />
          <InputBase
            fullWidth
            placeholder="Add a task — press Enter"
            value={quick}
            onChange={(e) => setQuick(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void quickAdd()}
            inputProps={{ maxLength: 160, "aria-label": "quick add task" }}
            sx={{ fontSize: 15.5, py: 1 }}
          />
          <Tooltip title="More options (date, priority)">
            <IconButton onClick={onNewTask} aria-label="new task with details">
              <TuneIcon />
            </IconButton>
          </Tooltip>
        </Stack>
      )}

      {/* filters */}
      <Stack direction="row" spacing={1} sx={{ mb: 2, overflowX: "auto", pb: 0.5, scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } }}>
        {(
          [
            ["all", "All"],
            ["today", "Today"],
            ["upcoming", "Upcoming"],
            ["overdue", "Overdue"],
          ] as const
        ).map(([key, label]) => (
          <Chip
            key={key}
            label={counts[key] ? `${label} · ${counts[key]}` : label}
            color={filter === key ? "primary" : "default"}
            variant={filter === key ? "filled" : "outlined"}
            onClick={() => setFilter(key)}
            sx={key === "overdue" && counts.overdue && filter !== key ? { color: "error.main", borderColor: "error.main" } : undefined}
          />
        ))}
      </Stack>

      {/* ✅ one-time: move the old Tasks into the Vault (copies — the originals stay as a backup) */}
      {pendingImport > 0 && (
        <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mb: 2, p: 1.75, borderRadius: 4, bgcolor: "surface.container", color: "surface.onContainer" }}>
          <Typography sx={{ flex: 1, fontSize: 14 }}>
            You have <b>{pendingImport}</b> task{pendingImport === 1 ? "" : "s"} from the old Tasks list. Move them into your Vault?
          </Typography>
          <Button
            variant="contained"
            size="small"
            disabled={importing}
            onClick={async () => {
              setImporting(true);
              try {
                await importOld();
              } finally {
                setImporting(false);
              }
            }}
          >
            {importing ? "Moving…" : "Move"}
          </Button>
        </Stack>
      )}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {/* first load: soft placeholder rows (no loading line — it disturbs the page transition) */}
      {loading && (
        <Stack spacing={1}>
          {[0, 1, 2].map((i) => (
            <Box key={i} sx={{ height: 60, borderRadius: 4, bgcolor: "surface.main", opacity: 0.55 }} />
          ))}
        </Stack>
      )}

      <Stack spacing={1}>{shown.map(row)}</Stack>

      {!loading && shown.length === 0 && (
        <Stack alignItems="center" spacing={1} sx={{ py: 6, color: "text.secondary", textAlign: "center" }}>
          <TaskAltIcon sx={{ fontSize: 48, opacity: 0.4 }} />
          <Typography>
            {filter === "all" ? (open.length === 0 && done.length ? "All done — nice! 🎉" : "No tasks yet.") : `Nothing ${filter === "today" ? "due today" : filter}.`}
          </Typography>
        </Stack>
      )}

      {/* completed — tucked away */}
      {done.length > 0 && (
        <Box sx={{ mt: 3 }}>
          <ButtonBase onClick={() => setShowDone(!showDone)} sx={{ borderRadius: 2, px: 1, py: 0.75, gap: 0.5, color: "text.secondary" }}>
            <ExpandMoreIcon sx={{ transform: showDone ? "rotate(180deg)" : "none", transition: "transform .25s" }} />
            <Typography sx={{ fontWeight: 600, fontSize: 14 }}>Completed · {done.length}</Typography>
          </ButtonBase>
          <Collapse in={showDone}>
            <Stack spacing={1} sx={{ mt: 1 }}>
              {done.map(row)}
            </Stack>
          </Collapse>
        </Box>
      )}

      <Dialog open={!!toDelete} onClose={() => setToDelete(null)}>
        <DialogTitle>Delete task?</DialogTitle>
        <DialogContent>“{toDelete?.title}” will be permanently deleted.</DialogContent>
        <DialogActions>
          <Button onClick={() => setToDelete(null)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            onClick={async () => {
              if (toDelete) await remove(toDelete._id);
              setToDelete(null);
            }}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
