import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTasks } from "../hooks";
import TaskForm from "../components/TaskForm";
import SheetTopBar from "../../../components/SheetTopBar";
import { useBackButton } from "../../../lib/useBackButton";
import type { Task } from "../types";
import {
  Alert,
  Box,
  Button,
  Card,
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

export default function TasksPage() {
  const { data, loading, error, addTask, removeTask } = useTasks();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const [formOpen, setFormOpen] = useState(false);
  useBackButton(formOpen, () => setFormOpen(false)); // 📱 phone Back closes the form

  // Home → "Add a task" opens the form straight away
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get("new")) {
      setParams({}, { replace: true });
      setFormOpen(true);
    }
  }, [params, setParams]);
  const [toDelete, setToDelete] = useState<Task | null>(null);

  return (
    // extra bottom space on phones so the floating + never hides the last task
    <Box sx={{ maxWidth: 900, mx: "auto", pb: { xs: 10, md: 0 } }}>
      {/* 📱 phones: the title is in the top bar */}
      <Typography
        variant="h4"
        fontWeight={700}
        gutterBottom
        sx={{ display: { xs: "none", md: "block" } }}
      >
        Tasks
      </Typography>

      {/* Desktop: form inline at the top. Phones: form opens full-screen from the + button. */}
      {!isMobile && (
        <Box sx={{ mb: 3 }}>
          <TaskForm onCreate={addTask} />
        </Box>
      )}

      {loading && <LinearProgress sx={{ my: 2 }} />}
      {error && <Alert severity="error" sx={{ my: 2 }}>{error}</Alert>}

      <Stack spacing={2}>
        {(data?.items ?? []).map((t) => (
          <Card key={t._id} variant="outlined">
            <CardContent>
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="flex-start"
                flexWrap="wrap"
                gap={1}
              >
                <Typography variant="h6" sx={{ wordBreak: "break-word", minWidth: 0 }}>
                  {t.title}
                </Typography>
                <Stack direction="row" spacing={1}>
                  <Chip label={t.priority} size="small" />
                  <Chip label={t.status} size="small" />
                </Stack>
              </Stack>
              {t.description && (
                <Typography color="text.secondary" sx={{ mt: 0.5, overflowWrap: "anywhere" }}>
                  {t.description}
                </Typography>
              )}
              {t.dueDate && (
                <Typography color="text.secondary" sx={{ mt: 0.5 }}>
                  Due: {new Date(t.dueDate).toLocaleDateString()}
                </Typography>
              )}
            </CardContent>
            <CardActions sx={{ justifyContent: "flex-end" }}>
              <Tooltip title="Delete">
                <IconButton aria-label="delete task" onClick={() => setToDelete(t)}>
                  <DeleteIcon />
                </IconButton>
              </Tooltip>
            </CardActions>
          </Card>
        ))}
        {!loading && (data?.items?.length ?? 0) === 0 && (
          <Typography color="text.secondary">
            No tasks yet — {isMobile ? "tap + to add one." : "add one above."}
          </Typography>
        )}
      </Stack>

      {/* Phones: big round + in thumb reach, opens the form full-screen */}
      {isMobile && (
        <>
          <Fab
            color="primary"
            aria-label="new task"
            onClick={() => setFormOpen(true)}
            sx={{
              position: "fixed",
              right: 16,
              bottom: "calc(16px + max(var(--bottom-nav, 0px), env(safe-area-inset-bottom)))",
            }}
          >
            <AddIcon />
          </Fab>
          <Dialog open={formOpen} onClose={() => setFormOpen(false)} fullScreen>
            {/* 📱 ← back top-left, Add top-right (submits the form below) */}
            <SheetTopBar title="New task" onBack={() => setFormOpen(false)} />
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
            {/* 📱 the main action sits at the BOTTOM, in thumb reach */}
            <Box sx={{ p: 2, pb: "calc(16px + env(safe-area-inset-bottom))" }}>
              <Button type="submit" form="new-task-form" variant="contained" size="large" fullWidth sx={{ py: 1.5, fontSize: 16 }}>
                Add task
              </Button>
            </Box>
          </Dialog>
        </>
      )}

      {/* Confirm before deleting — accidental taps are easy on a phone */}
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
