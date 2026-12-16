import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, useMediaQuery, useTheme } from "@mui/material";
import TaskForm from "./TaskForm";
import SheetTopBar from "../../../components/SheetTopBar";
import { useBackButton } from "../../../lib/useBackButton";
import { createNote } from "../../notes/api";

/** ✅ "Add a task": full screen on phones (Add at the bottom), a small dialog on desktop. */
export default function NewTaskDialog({
  open,
  onClose,
  onCreated,
  voice,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
  /** 🎤 "Voice task": open already listening */
  voice?: boolean;
}) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  useBackButton(open, onClose); // 📱 phone Back closes the form

  return (
    <>
      {/* new task with details: full screen on phones, a dialog on desktop */}
      <Dialog open={open} onClose={() => onClose()} fullScreen={isMobile} fullWidth maxWidth="xs">
        {isMobile ? <SheetTopBar title={voice ? "Voice task" : "New task"} onBack={() => onClose()} /> : <DialogTitle>{voice ? "Voice task" : "New task"}</DialogTitle>}
        <DialogContent>
          <Box sx={{ mt: 1 }}>
            <TaskForm
              formId="new-task-form"
              startListening={voice}
              onCreate={async (input) => {
                await createNote({ title: input.title, content: input.content ?? "", todo: { priority: "medium", ...input.todo } });
                onClose();
                onCreated?.();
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
            <Button onClick={() => onClose()}>Cancel</Button>
            <Button type="submit" form="new-task-form" variant="contained">
              Add task
            </Button>
          </DialogActions>
        )}
      </Dialog>
    </>
  );
}
