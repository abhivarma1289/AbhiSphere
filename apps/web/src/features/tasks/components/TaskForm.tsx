import { useState } from "react";
import { Chip, Stack, TextField, Typography } from "@mui/material";
import type { TodoInput, TodoPriority } from "../../notes/types";

type Props = {
  onCreate: (input: { title: string; content?: string; todo: TodoInput }) => Promise<void> | void;
  /** the submit button lives outside (`<Button type="submit" form={formId}>`) */
  formId: string;
};

const PRIORITIES: { value: TodoPriority; label: string; color: string }[] = [
  { value: "low", label: "Low", color: "#10b981" },
  { value: "medium", label: "Medium", color: "#f59e0b" },
  { value: "high", label: "High", color: "#ef4444" },
];

/** New task = a note with a to-do part: title · optional details · due date AND time · priority. */
export default function TaskForm({ onCreate, formId }: Props) {
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [due, setDue] = useState(""); // "2026-12-12T18:00" (local time)
  const [priority, setPriority] = useState<TodoPriority>("medium");

  return (
    <Stack
      spacing={2.25}
      component="form"
      id={formId}
      onSubmit={async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim()) return;
        await onCreate({
          title: title.trim(),
          content: details.trim() || undefined,
          todo: { priority, ...(due ? { dueAt: new Date(due).toISOString() } : {}) },
        });
        setTitle("");
        setDetails("");
        setDue("");
        setPriority("medium");
      }}
    >
      <TextField label="What needs doing?" value={title} onChange={(e) => setTitle(e.target.value)} fullWidth required autoFocus slotProps={{ htmlInput: { maxLength: 160 } }} />
      <TextField label="Details (optional)" value={details} onChange={(e) => setDetails(e.target.value)} fullWidth multiline minRows={2} />
      <TextField
        label="Due"
        type="datetime-local"
        value={due}
        onChange={(e) => setDue(e.target.value)}
        helperText="Date and time — e.g. today 6:00 PM"
        slotProps={{ inputLabel: { shrink: true } }}
      />
      <Stack spacing={1}>
        <Typography variant="caption" color="text.secondary">
          Priority
        </Typography>
        <Stack direction="row" spacing={1}>
          {PRIORITIES.map((p) => (
            <Chip
              key={p.value}
              label={p.label}
              onClick={() => setPriority(p.value)}
              variant={priority === p.value ? "filled" : "outlined"}
              sx={priority === p.value ? { bgcolor: p.color, color: "#fff", "&:hover": { bgcolor: p.color } } : { borderColor: p.color, color: p.color }}
            />
          ))}
        </Stack>
      </Stack>
    </Stack>
  );
}
