import { useEffect, useRef, useState } from "react";
import { Chip, CircularProgress, IconButton, InputAdornment, Stack, TextField, Tooltip, Typography } from "@mui/material";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import AddIcon from "@mui/icons-material/Add";
import CheckIcon from "@mui/icons-material/Check";
import { createNote, extractTasks, type FoundTask } from "../../notes/api";
import { friendlyDue, toLocalInput } from "../../notes/todoUtils";
import MicNoneOutlinedIcon from "@mui/icons-material/MicNoneOutlined";
import DictationBar from "../../../components/DictationBar";
import { useDictation } from "../../voice/useDictation";
import { useSpeechLang } from "../../voice/speech-langs";
import type { TodoInput, TodoPriority } from "../../notes/types";

type Props = {
  onCreate: (input: { title: string; content?: string; todo: TodoInput }) => Promise<void> | void;
  /** the submit button lives outside (`<Button type="submit" form={formId}>`) */
  formId: string;
  /** 🎤 "Voice task": start listening as soon as the form opens */
  startListening?: boolean;
};

const PRIORITIES: { value: TodoPriority; label: string; color: string }[] = [
  { value: "low", label: "Low", color: "#10b981" },
  { value: "medium", label: "Medium", color: "#f59e0b" },
  { value: "high", label: "High", color: "#ef4444" },
];

/** New task = a note with a to-do part: title · optional details · due date AND time · priority. */
export default function TaskForm({ onCreate, formId, startListening }: Props) {
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [due, setDue] = useState(""); // "2026-12-12T18:00" (local time)
  const [priority, setPriority] = useState<TodoPriority>("medium");

  // 🧠 Wave 3: the AI reads what you said/typed and fills in title · due · priority
  const [understanding, setUnderstanding] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [extra, setExtra] = useState<(FoundTask & { added?: boolean })[]>([]); // "you also said…"
  async function understand(text: string) {
    if (!text.trim()) return;
    setUnderstanding(true);
    try {
      const { tasks } = await extractTasks(text);
      if (tasks.length === 0) return; // nothing found → keep what you said as the title
      const [first, ...rest] = tasks;
      setTitle(first.title);
      setDue(toLocalInput(first.dueAt));
      setPriority(first.priority);
      setExtra(rest);
      setUnderstood(true);
    } catch {
      /* AI busy → the words stay as the title, you can fill the rest by hand */
    } finally {
      setUnderstanding(false);
    }
  }
  async function addExtra(i: number) {
    const t = extra[i];
    await createNote({ title: t.title, content: "", todo: { priority: t.priority, ...(t.dueAt ? { dueAt: t.dueAt } : {}) } });
    setExtra((list) => list.map((x, j) => (j === i ? { ...x, added: true } : x)));
  }

  // 🎤 speak the task → typed into the title, then the AI understands it
  const [speechLang] = useSpeechLang();
  const dictation = useDictation(speechLang, (words) => {
    setTitle(words.slice(0, 160));
    void understand(words);
  });
  const started = useRef(false);
  useEffect(() => {
    if (startListening && dictation.supported && !started.current) {
      started.current = true;
      dictation.start();
    }
  }, [startListening, dictation]);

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
      {dictation.active ? (
        <Stack spacing={0.75}>
          <Typography variant="caption" color="text.secondary" sx={{ px: 0.5 }}>
            Say the task… then ✓
          </Typography>
          <DictationBar talking={dictation.talking} onCancel={dictation.cancel} onDone={dictation.done} />
        </Stack>
      ) : (
        <TextField
          label="What needs doing?"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          fullWidth
          required
          autoFocus={!startListening}
          slotProps={{
            htmlInput: { maxLength: 160 },
            input: {
              endAdornment: (
                <InputAdornment position="end">
                  {understanding ? (
                    <CircularProgress size={20} sx={{ mr: 1 }} />
                  ) : (
                    title.trim().length > 3 && (
                      <Tooltip title="✨ Understand — fill in the date and priority from what I typed">
                        <IconButton aria-label="understand" onClick={() => void understand(title)}>
                          <AutoAwesomeIcon sx={{ color: "primary.main" }} />
                        </IconButton>
                      </Tooltip>
                    )
                  )}
                  {dictation.supported && (
                  <Tooltip title="Say it">
                    <IconButton aria-label="say the task" onClick={dictation.start} edge="end">
                      <MicNoneOutlinedIcon />
                    </IconButton>
                  </Tooltip>
                  )}
                </InputAdornment>
              ),
            },
          }}
        />
      )}
      {understood && (
        <Typography variant="caption" sx={{ color: "primary.main", px: 0.5, mt: "-8px !important", display: "flex", alignItems: "center", gap: 0.5 }}>
          <AutoAwesomeIcon sx={{ fontSize: 14 }} /> Filled in from what you said — check and change anything.
        </Typography>
      )}
      {extra.length > 0 && (
        <Stack spacing={0.75}>
          <Typography variant="caption" color="text.secondary">
            You also said:
          </Typography>
          <Stack direction="row" flexWrap="wrap" gap={1}>
            {extra.map((t, i) => (
              <Chip
                key={i}
                icon={t.added ? <CheckIcon /> : <AddIcon />}
                label={`${t.title}${t.dueAt ? ` · ${friendlyDue(t.dueAt)}` : ""}`}
                color={t.added ? "primary" : "default"}
                variant={t.added ? "filled" : "outlined"}
                disabled={t.added}
                onClick={() => void addExtra(i)}
              />
            ))}
          </Stack>
        </Stack>
      )}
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
