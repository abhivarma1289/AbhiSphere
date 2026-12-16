import { Box, Button, Chip, CircularProgress, Stack, Typography } from "@mui/material";
import AddTaskIcon from "@mui/icons-material/AddTask";
import NoteAddOutlinedIcon from "@mui/icons-material/NoteAddOutlined";
import TaskAltIcon from "@mui/icons-material/TaskAlt";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import PaymentsOutlinedIcon from "@mui/icons-material/PaymentsOutlined";
import HandshakeOutlinedIcon from "@mui/icons-material/HandshakeOutlined";
import { money } from "../../expenses/types";
import type { ChatAction } from "../api";
import { remindSummary } from "../../notes/todoUtils";

const KIND = {
  create_task: { label: "New task", icon: AddTaskIcon },
  create_note: { label: "New note", icon: NoteAddOutlinedIcon },
  complete_task: { label: "Mark as done", icon: TaskAltIcon },
  add_expense: { label: "Log expense", icon: PaymentsOutlinedIcon },
  add_debt: { label: "Lend & borrow", icon: HandshakeOutlinedIcon },
} as const;

const due = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

type Props = {
  action: ChatAction;
  onDecide: (decision: "save" | "cancel") => void;
  onOpen: (noteId: string) => void;
};

/**
 * ✍️ What the AI wants to save — nothing happens until you tap Save.
 * (In voice mode, saying "yes" / "no" does the same.)
 */
export default function ActionCard({ action, onDecide, onOpen }: Props) {
  const { label, icon: Icon } = KIND[action.kind];
  const pending = action.status === "pending";
  const saving = action.status === "saving";
  const saved = action.status === "saved";

  return (
    <Box
      sx={{
        mt: 1.25,
        p: 1.5,
        borderRadius: 4,
        bgcolor: "surface.main",
        border: 1,
        borderColor: pending ? "primary.main" : "divider",
        opacity: action.status === "cancelled" ? 0.55 : 1,
        transition: "border-color .2s, opacity .2s",
      }}
    >
      <Stack direction="row" spacing={1.25} alignItems="flex-start">
        <Icon color={pending ? "primary" : "action"} sx={{ mt: 0.25 }} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="caption" color="text.secondary">
            {label}
          </Typography>
          {action.kind === "add_debt" ? (
            <Typography sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
              {action.debtDirection === "lent" ? `${action.person} owes you ` : `You borrowed from ${action.person} `}
              <Box component="span" sx={{ color: action.debtDirection === "lent" ? "success.main" : "error.main" }}>
                {money(action.amount ?? 0)}
              </Box>
            </Typography>
          ) : action.kind === "add_expense" ? (
            <Typography sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
              <Box component="span" sx={{ color: action.expenseType === "credit" ? "success.main" : "error.main" }}>
                {action.expenseType === "credit" ? "+" : "−"}
                {money(action.amount ?? 0)}
              </Box>{" "}
              · {action.title}
            </Typography>
          ) : (
            <Typography sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>{action.title}</Typography>
          )}
          {action.kind === "add_debt" && (
            <Stack direction="row" spacing={0.75} sx={{ mt: 0.5 }} flexWrap="wrap" useFlexGap>
              <Chip
                size="small"
                label={action.dueAt ? `${action.debtDirection === "lent" ? "Get back" : "Give back"} by ${due(action.dueAt)}` : "No return date"}
              />
            </Stack>
          )}
          {action.kind === "add_expense" && (
            <Stack direction="row" spacing={0.75} sx={{ mt: 0.5 }} flexWrap="wrap" useFlexGap>
              <Chip size="small" label={action.category ?? "Other"} />
              {action.date && (
                <Chip size="small" variant="outlined" label={new Date(action.date).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })} />
              )}
            </Stack>
          )}
          {action.kind === "create_note" && action.content && (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}
            >
              {action.content}
            </Typography>
          )}
          {action.kind === "create_task" && (
            <Stack direction="row" spacing={0.75} sx={{ mt: 0.5 }} flexWrap="wrap" useFlexGap>
              <Chip size="small" label={action.dueAt ? `⏰ ${due(action.dueAt)}` : "No due date"} />
              {action.remind && <Chip size="small" variant="outlined" label={`🔔 ${remindSummary(action.remind, !!action.dueAt)}`} />}
              {action.priority === "high" && <Chip size="small" color="error" variant="outlined" label="High priority" />}
              {action.priority === "low" && <Chip size="small" variant="outlined" label="Low priority" />}
            </Stack>
          )}
        </Box>
      </Stack>

      <Stack direction="row" spacing={1} justifyContent="flex-end" alignItems="center" sx={{ mt: 1.25 }}>
        {(pending || saving) && (
          <>
            <Button size="small" disabled={saving} onClick={() => onDecide("cancel")} sx={{ textTransform: "none" }}>
              Cancel
            </Button>
            <Button
              size="small"
              variant="contained"
              disableElevation
              disabled={saving}
              onClick={() => onDecide("save")}
              startIcon={saving ? <CircularProgress size={14} color="inherit" /> : undefined}
              sx={{ textTransform: "none", borderRadius: 5, px: 2 }}
            >
              {action.kind === "complete_task" ? "Mark done" : "Save"}
            </Button>
          </>
        )}
        {saved && (
          <>
            <Stack direction="row" spacing={0.5} alignItems="center" sx={{ color: "success.main", mr: "auto" }}>
              <CheckCircleIcon fontSize="small" />
              <Typography variant="body2">{action.kind === "complete_task" ? "Done" : "Saved"}</Typography>
            </Stack>
            {action.resultNoteId && (
              <Button size="small" onClick={() => onOpen(action.resultNoteId!)} sx={{ textTransform: "none" }}>
                Open
              </Button>
            )}
          </>
        )}
        {action.status === "cancelled" && (
          <Typography variant="body2" color="text.secondary">
            Not saved
          </Typography>
        )}
      </Stack>
    </Box>
  );
}
