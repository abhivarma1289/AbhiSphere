import { useEffect, useState } from "react";
import { Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from "@mui/material";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import EventOutlinedIcon from "@mui/icons-material/EventOutlined";
import { createNote, type FoundTask } from "../api";
import { friendlyDue, PRIORITY_COLOR } from "../todoUtils";

/**
 * ✨ "Found 2 tasks — add them?" (N12)
 * The AI only SUGGESTS — you tick which ones to keep. Nothing is added without your tap.
 */
export default function TaskSuggestions({
  tasks,
  from,
  onClose,
  onAdded,
}: {
  tasks: FoundTask[] | null; // null/[] = closed
  from: string; // e.g. "your voice note"
  onClose: () => void;
  onAdded: (count: number) => void;
}) {
  const [picked, setPicked] = useState<boolean[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => setPicked((tasks ?? []).map(() => true)), [tasks]);

  const count = picked.filter(Boolean).length;

  async function add() {
    if (!tasks) return;
    setSaving(true);
    try {
      const chosen = tasks.filter((_, i) => picked[i]);
      for (const t of chosen) {
        await createNote({ title: t.title, content: "", todo: { priority: t.priority, ...(t.dueAt ? { dueAt: t.dueAt } : {}) } });
      }
      onAdded(chosen.length);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={!!tasks?.length} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <AutoAwesomeIcon sx={{ color: "primary.main" }} />
        Found {tasks?.length} task{tasks?.length === 1 ? "" : "s"}
      </DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          In {from}. Pick the ones to add to your tasks:
        </Typography>
        <Stack spacing={1}>
          {tasks?.map((t, i) => (
            <Stack
              key={i}
              direction="row"
              alignItems="center"
              spacing={1}
              onClick={() => setPicked((p) => p.map((v, j) => (j === i ? !v : v)))}
              sx={{ cursor: "pointer", bgcolor: "surface.main", borderRadius: 3, pr: 1.5, py: 0.5, opacity: picked[i] ? 1 : 0.55, transition: "opacity .2s" }}
            >
              <Checkbox checked={!!picked[i]} tabIndex={-1} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontWeight: 500, fontSize: 15 }}>{t.title}</Typography>
                <Stack direction="row" spacing={1.25} alignItems="center" sx={{ fontSize: 12.5, color: "text.secondary" }}>
                  {t.dueAt && (
                    <Stack direction="row" spacing={0.5} alignItems="center">
                      <EventOutlinedIcon sx={{ fontSize: 14 }} />
                      <span>{friendlyDue(t.dueAt)}</span>
                    </Stack>
                  )}
                  {t.priority === "high" && <span style={{ color: PRIORITY_COLOR.high, fontWeight: 600 }}>High priority</span>}
                </Stack>
              </Box>
            </Stack>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Not now</Button>
        <Button variant="contained" onClick={() => void add()} disabled={!count || saving}>
          {saving ? "Adding…" : count === tasks?.length && count > 1 ? `Add all ${count}` : `Add ${count}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
