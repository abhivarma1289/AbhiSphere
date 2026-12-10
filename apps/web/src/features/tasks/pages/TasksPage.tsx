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
  LinearProgress,
  Portal,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import CheckIcon from "@mui/icons-material/Check";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EventOutlinedIcon from "@mui/icons-material/EventOutlined";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import TaskAltIcon from "@mui/icons-material/TaskAlt";
import TuneIcon from "@mui/icons-material/Tune";
import { useTasks } from "../hooks";
import TaskForm from "../components/TaskForm";
import SheetTopBar from "../../../components/SheetTopBar";
import { useBackButton } from "../../../lib/useBackButton";
import type { Task } from "../types";

type Filter = "all" | "today" | "upcoming" | "overdue";

const PRIORITY_COLOR: Record<string, string> = { high: "#ef4444", medium: "#f59e0b", low: "#10b981" };

/** midnight today, in the user's timezone */
function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** "Today" · "Tomorrow" · "Yesterday" · "Mon 15 Dec" */
function friendlyDate(iso: string): string {
  const day = new Date(iso);
  day.setHours(0, 0, 0, 0);
  const diff = Math.round((day.getTime() - startOfToday().getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return day.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function dueState(t: Task): "overdue" | "today" | "upcoming" | "none" {
  if (!t.dueDate) return "none";
  const day = new Date(t.dueDate);
  day.setHours(0, 0, 0, 0);
  const today = startOfToday().getTime();
  if (day.getTime() < today) return "overdue";
  if (day.getTime() === today) return "today";
  return "upcoming";
}

/** ✅ Tasks: tap the circle to complete · filters · quick add · completed tucked away. */
export default function TasksPage() {
  const { data, loading, error, addTask, removeTask, toggleDone } = useTasks();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const [formOpen, setFormOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [showDone, setShowDone] = useState(false);
  const [quick, setQuick] = useState("");
  const [toDelete, setToDelete] = useState<Task | null>(null);
  useBackButton(formOpen, () => setFormOpen(false)); // 📱 phone Back closes the form

  // Home → "Add a task" opens the form straight away
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get("new")) {
      setParams({}, { replace: true });
      setFormOpen(true);
    }
  }, [params, setParams]);

  const items = useMemo(() => data?.items ?? [], [data]);
  const open = items.filter((t) => t.status !== "done");
  const done = items.filter((t) => t.status === "done");
  const counts = {
    all: open.length,
    today: open.filter((t) => dueState(t) === "today").length,
    upcoming: open.filter((t) => dueState(t) === "upcoming").length,
    overdue: open.filter((t) => dueState(t) === "overdue").length,
  };
  const shown = open
    .filter((t) => filter === "all" || dueState(t) === filter)
    // overdue first, then by due date, undated last
    .sort((a, b) => (a.dueDate ? Date.parse(a.dueDate) : Infinity) - (b.dueDate ? Date.parse(b.dueDate) : Infinity));

  async function quickAdd() {
    const title = quick.trim();
    if (!title) return;
    setQuick("");
    await addTask({ title, priority: "medium" });
  }

  const row = (t: Task, i: number) => {
    const isDone = t.status === "done";
    const state = dueState(t);
    return (
      <Stack
        key={t._id}
        direction="row"
        alignItems="flex-start"
        spacing={1.5}
        sx={{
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
        {/* ✓ the circle — tap to complete */}
        <IconButton
          onClick={() => void toggleDone(t)}
          aria-label={isDone ? "mark as not done" : "mark as done"}
          sx={{
            mt: 0.25,
            width: 30,
            height: 30,
            p: 0,
            border: 2,
            borderColor: isDone ? "primary.main" : PRIORITY_COLOR[t.priority] ?? "divider",
            bgcolor: isDone ? "primary.main" : "transparent",
            color: "background.default",
            transition: "all .25s cubic-bezier(.16,1,.3,1)",
            "&:hover": { bgcolor: isDone ? "primary.main" : "action.hover" },
            "&:active": { transform: "scale(.85)" },
          }}
        >
          <CheckIcon sx={{ fontSize: 18, transform: isDone ? "scale(1)" : "scale(0)", transition: "transform .3s cubic-bezier(.34,1.56,.64,1)" }} />
        </IconButton>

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
          {t.description && (
            <Typography sx={{ fontSize: 13.5, color: "text.secondary", mt: 0.25, overflowWrap: "anywhere" }}>{t.description}</Typography>
          )}
          {(t.dueDate || t.priority === "high") && (
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 0.75 }}>
              {t.dueDate && (
                <Stack
                  direction="row"
                  spacing={0.5}
                  alignItems="center"
                  sx={{ fontSize: 12.5, color: !isDone && state === "overdue" ? "error.main" : !isDone && state === "today" ? "primary.main" : "text.secondary", fontWeight: 500 }}
                >
                  <EventOutlinedIcon sx={{ fontSize: 15 }} />
                  <span>{friendlyDate(t.dueDate)}</span>
                </Stack>
              )}
              {t.priority === "high" && (
                <Typography sx={{ fontSize: 12.5, color: PRIORITY_COLOR.high, fontWeight: 600 }}>High priority</Typography>
              )}
            </Stack>
          )}
        </Box>

        <Tooltip title="Delete">
          <IconButton
            className="row-delete"
            aria-label="delete task"
            onClick={() => setToDelete(t)}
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

      {loading && !data && <LinearProgress sx={{ mb: 2 }} />}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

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
              hideSubmit
              onCreate={async (input) => {
                await addTask(input);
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
              if (toDelete) await removeTask(toDelete._id);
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
