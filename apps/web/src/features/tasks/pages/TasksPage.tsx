import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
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
  Fab,
  IconButton,
  InputBase,
  Portal,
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
import { dueState, friendlyDue, PRIORITY_COLOR } from "../../notes/todoUtils";
import type { Note } from "../../notes/types";
import { useSmoothNavigate } from "../../../lib/useSmoothNavigate";
import TaskForm from "../components/TaskForm";
import SheetTopBar from "../../../components/SheetTopBar";
import { useBackButton } from "../../../lib/useBackButton";

type Filter = "all" | "today" | "upcoming" | "overdue";

/** ✅ Tasks: tap the circle to complete · filters · quick add · completed tucked away. */
export default function TasksPage() {
  const { tasks, error, pendingImport, add, toggle, remove, importOld } = useVaultTasks();
  const navigate = useSmoothNavigate();
  const loading = tasks === null;
  const [importing, setImporting] = useState(false);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const [formOpen, setFormOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [showDone, setShowDone] = useState(false);
  const [quick, setQuick] = useState("");
  const [toDelete, setToDelete] = useState<Note | null>(null);
  useBackButton(formOpen, () => setFormOpen(false)); // 📱 phone Back closes the form

  // Home → "Add a task" opens the form straight away
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get("new")) {
      setParams({}, { replace: true });
      setFormOpen(true);
    }
  }, [params, setParams]);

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
    const isDone = !!t.todo?.done;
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
          bgcolor: "surface.main",
          borderRadius: 4,
          px: 1.5,
          py: 1.25,
          transition: "background-color .2s, opacity .3s",
          opacity: isDone ? 0.6 : 1,
          "&:hover": { bgcolor: "surface.high" },
          "&:hover .row-delete": { opacity: 1 },
          animation: `taskIn .8s cubic-bezier(.22,1,.36,1) ${200 + Math.min(i, 12) * 60}ms backwards`,
          "@keyframes taskIn": { from: { opacity: 0, transform: "translateY(10px)" }, to: { opacity: 1, transform: "none" } },
          "html[data-motion='reduced'] &": { animation: "none" },
        }}
      >
        <Box sx={{ pt: 0.25 }}>
          <TodoCheck done={isDone} priority={priority} onToggle={() => void toggle(t)} />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0, pt: 0.5 }}>
          <Typography
            sx={{
              fontSize: 15.5,
              fontWeight: 500,
              lineHeight: 1.35,
              overflowWrap: "anywhere",
              textDecoration: isDone ? "line-through" : "none",
              color: isDone ? "text.secondary" : "text.primary",
            }}
          >
            {t.title}
          </Typography>
          {t.content && (
            <Typography sx={{ fontSize: 13.5, color: "text.secondary", mt: 0.25, overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
              {t.content}
            </Typography>
          )}
          {(t.todo?.dueAt || priority === "high") && (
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
    <Box sx={{ maxWidth: 760, mx: "auto", pb: { xs: 10, md: 2 } }}>
      {/* 💻 desktop title (📱 phones: in the top bar) */}
      {!isMobile && (
        <Typography variant="h4" sx={{ mb: 2.5 }}>
          Tasks
        </Typography>
      )}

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
            <IconButton onClick={() => setFormOpen(true)} aria-label="new task with details">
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

      {/* 📱 + in thumb reach (portaled → never moves with page animations) */}
      {isMobile && (
        <Portal>
          <Fab
            aria-label="new task"
            onClick={() => setFormOpen(true)}
            sx={{ position: "fixed", right: 16, bottom: "calc(16px + max(var(--bottom-nav, 0px), env(safe-area-inset-bottom)))" }}
          >
            <AddIcon />
          </Fab>
        </Portal>
      )}

      {/* new task with details: full screen on phones, a dialog on desktop */}
      <Dialog open={formOpen} onClose={() => setFormOpen(false)} fullScreen={isMobile} fullWidth maxWidth="xs">
        {isMobile ? <SheetTopBar title="New task" onBack={() => setFormOpen(false)} /> : <DialogTitle>New task</DialogTitle>}
        <DialogContent>
          <Box sx={{ mt: 1 }}>
            <TaskForm
              formId="new-task-form"
              onCreate={async (input) => {
                await add(input);
                setFormOpen(false);
              }}
            />
          </Box>
        </DialogContent>
        {isMobile ? (
          // 📱 the main action sits at the BOTTOM, in thumb reach
          <Box sx={{ p: 2, pb: "calc(16px + env(safe-area-inset-bottom))" }}>
            <Button type="submit" form="new-task-form" variant="contained" size="large" fullWidth sx={{ py: 1.5, fontSize: 16 }}>
              Add task
            </Button>
          </Box>
        ) : (
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button type="submit" form="new-task-form" variant="contained">
              Add task
            </Button>
          </DialogActions>
        )}
      </Dialog>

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
