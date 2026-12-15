import { useState } from "react";
import { Box, Button, Chip, Drawer, IconButton, Stack, Switch, TextField, Typography } from "@mui/material";
import NotificationsActiveOutlinedIcon from "@mui/icons-material/NotificationsActiveOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import AddIcon from "@mui/icons-material/Add";
import type { Remind } from "../types";
import { remindSummary, spanLabel, toLocalInput } from "../todoUtils";
import NotificationsCard from "../../notifications/NotificationsCard";

const BEFORE = [10, 30, 60, 1440];
const REPEAT = [15, 30, 60, 120, 1440];
const MAX_CUSTOM = 5;
const DEFAULT: Remind = { atDue: true, before: [], custom: [] };

type Props = {
  value?: Remind;
  hasDue: boolean;
  onChange: (r: Remind | undefined) => void;
};

/**
 * 🔔 A task's reminder settings (N13): a chip that opens a bottom sheet (thumb-friendly on phones).
 * At due · before (10 min / 30 min / 1 h / 1 day) · repeat every N until done · custom times.
 */
export default function RemindersEditor({ value, hasDue, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const r = value ?? DEFAULT;
  const set = (patch: Partial<Remind>) => onChange({ ...r, ...patch });

  const toggleBefore = (m: number) =>
    set({ before: r.before.includes(m) ? r.before.filter((b) => b !== m) : [...r.before, m].sort((a, b) => b - a) });

  return (
    <>
      <Chip
        icon={<NotificationsActiveOutlinedIcon />}
        label={remindSummary(value, hasDue)}
        variant="outlined"
        onClick={() => setOpen(true)}
        sx={{ maxWidth: "100%" }}
      />
      <Drawer
        anchor="bottom"
        open={open}
        onClose={() => setOpen(false)}
        slotProps={{
          paper: { sx: { borderTopLeftRadius: 24, borderTopRightRadius: 24, maxWidth: 560, mx: "auto", maxHeight: "85dvh" } },
        }}
      >
        <Box sx={{ p: 2.5, pb: "calc(20px + env(safe-area-inset-bottom))" }}>
          <Box sx={{ width: 36, height: 4, borderRadius: 2, bgcolor: "divider", mx: "auto", mb: 2 }} />
          <Typography variant="h6" sx={{ fontWeight: 600 }}>
            Reminders
          </Typography>
          {!hasDue && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Set a due time to get "at due" and "before" reminders.
            </Typography>
          )}

          {/* at the due time */}
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: 2 }}>
            <Typography>At the due time</Typography>
            <Switch checked={r.atDue} disabled={!hasDue} onChange={(e) => set({ atDue: e.target.checked })} />
          </Stack>

          {/* before */}
          <Typography variant="subtitle2" color="text.secondary" sx={{ mt: 2, mb: 1 }}>
            Also before
          </Typography>
          <Stack direction="row" flexWrap="wrap" gap={1}>
            {BEFORE.map((m) => (
              <Chip
                key={m}
                label={spanLabel(m)}
                disabled={!hasDue}
                color={r.before.includes(m) ? "primary" : "default"}
                variant={r.before.includes(m) ? "filled" : "outlined"}
                onClick={() => toggleBefore(m)}
              />
            ))}
          </Stack>

          {/* repeat */}
          <Typography variant="subtitle2" color="text.secondary" sx={{ mt: 2.5, mb: 1 }}>
            Keep reminding me every
          </Typography>
          <Stack direction="row" flexWrap="wrap" gap={1}>
            <Chip
              label="Off"
              color={!r.everyMin ? "primary" : "default"}
              variant={!r.everyMin ? "filled" : "outlined"}
              onClick={() => set({ everyMin: undefined, until: undefined })}
            />
            {REPEAT.map((m) => (
              <Chip
                key={m}
                label={spanLabel(m)}
                color={r.everyMin === m ? "primary" : "default"}
                variant={r.everyMin === m ? "filled" : "outlined"}
                onClick={() => set({ everyMin: m, until: r.until ?? "done" })}
              />
            ))}
          </Stack>
          {!!r.everyMin && (
            <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 1.25 }}>
              <Chip
                label="Until I tick it done"
                color={r.until !== "due" ? "primary" : "default"}
                variant={r.until !== "due" ? "filled" : "outlined"}
                onClick={() => set({ until: "done" })}
              />
              <Chip
                label="Until the due time"
                disabled={!hasDue}
                color={r.until === "due" ? "primary" : "default"}
                variant={r.until === "due" ? "filled" : "outlined"}
                onClick={() => set({ until: "due" })}
              />
            </Stack>
          )}

          {/* custom times */}
          <Typography variant="subtitle2" color="text.secondary" sx={{ mt: 2.5, mb: 1 }}>
            Custom times
          </Typography>
          <Stack spacing={1}>
            {r.custom.map((iso, i) => (
              <Stack key={i} direction="row" spacing={1} alignItems="center">
                <TextField
                  type="datetime-local"
                  size="small"
                  fullWidth
                  value={toLocalInput(iso)}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const next = [...r.custom];
                    next[i] = new Date(e.target.value).toISOString();
                    set({ custom: next });
                  }}
                />
                <IconButton aria-label="remove time" onClick={() => set({ custom: r.custom.filter((_, j) => j !== i) })}>
                  <DeleteOutlineIcon />
                </IconButton>
              </Stack>
            ))}
            {r.custom.length < MAX_CUSTOM && (
              <Button
                startIcon={<AddIcon />}
                onClick={() => {
                  const inAnHour = new Date(Date.now() + 3_600_000);
                  inAnHour.setMinutes(0, 0, 0);
                  set({ custom: [...r.custom, inAnHour.toISOString()] });
                }}
                sx={{ alignSelf: "flex-start", textTransform: "none" }}
              >
                Add a time
              </Button>
            )}
          </Stack>

          {/* 🔔 not on yet on this phone → offer it right here */}
          <Box sx={{ mt: 2.5 }}>
            <NotificationsCard compact />
          </Box>
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
            Saved with the task. Repeats pause from 10 PM to 7 AM.
          </Typography>
          <Stack direction="row" justifyContent="space-between" sx={{ mt: 1.5 }}>
            <Button onClick={() => onChange(undefined)} sx={{ textTransform: "none" }}>
              Reset
            </Button>
            <Button variant="contained" disableElevation onClick={() => setOpen(false)} sx={{ borderRadius: 5, px: 3, textTransform: "none" }}>
              Done
            </Button>
          </Stack>
        </Box>
      </Drawer>
    </>
  );
}
