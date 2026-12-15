import { useEffect, useState } from "react";
import { Alert, Box, Button, Chip, Drawer, InputBase, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { useBackButton } from "../../../lib/useBackButton";
import { createExpense, deleteExpense, updateExpense } from "../api";
import { CATEGORY_EMOJI, CREDIT_CATEGORIES, DEBIT_CATEGORIES, type Expense, type ExpenseType } from "../types";

type Props = {
  open: boolean;
  /** set → edit this entry · undefined → add a new one */
  expense?: Expense;
  onClose: () => void;
  onSaved: () => void;
};

const pad = (n: number) => String(n).padStart(2, "0");
/** <input type="date"> wants "2026-12-15" in LOCAL time */
const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** "2026-12-15" → today: now · another day: noon that day (so the timezone never moves it to the wrong day) */
function dayToIso(day: string, keep?: string): string {
  if (keep && toDay(new Date(keep)) === day) return keep; // date unchanged → keep the exact time
  if (day === toDay(new Date())) return new Date().toISOString();
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12).toISOString();
}

/**
 * 💸 Add / edit one entry — a bottom sheet with a BIG amount (number keypad on phones),
 * Spent / Received, category chips, a note and the day.
 */
export default function ExpenseSheet({ open, expense, onClose, onSaved }: Props) {
  const [type, setType] = useState<ExpenseType>("debit");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Food");
  const [note, setNote] = useState("");
  const [day, setDay] = useState(toDay(new Date()));
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  useBackButton(open, onClose); // 📱 phone Back closes the sheet

  // fill the form each time it opens
  useEffect(() => {
    if (!open) return;
    setType(expense?.type ?? "debit");
    setAmount(expense ? String(expense.amount) : "");
    setCategory(expense?.category ?? "Food");
    setNote(expense?.note ?? "");
    setDay(toDay(expense ? new Date(expense.date) : new Date()));
    setConfirmDelete(false);
    setError("");
    setSaving(false);
  }, [open, expense]);

  const value = Number(amount);
  const valid = amount.trim() !== "" && Number.isFinite(value) && value > 0 && /^\d+(\.\d{1,2})?$/.test(amount.trim());
  const categories = type === "debit" ? DEBIT_CATEGORIES : CREDIT_CATEGORIES;

  function pickType(t: ExpenseType | null) {
    if (!t) return;
    setType(t);
    const list = t === "debit" ? DEBIT_CATEGORIES : CREDIT_CATEGORIES;
    if (!list.includes(category)) setCategory(t === "debit" ? "Food" : "Salary");
  }

  async function save() {
    if (!valid) return;
    setSaving(true);
    setError("");
    try {
      const input = { type, amount: value, category, note: note.trim(), date: dayToIso(day, expense?.date) };
      if (expense) await updateExpense(expense._id, input);
      else await createExpense(input);
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
      setSaving(false);
    }
  }

  async function remove() {
    if (!expense) return;
    if (!confirmDelete) return setConfirmDelete(true); // first tap asks, second tap deletes
    setSaving(true);
    try {
      await deleteExpense(expense._id);
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
      setSaving(false);
    }
  }

  return (
    <Drawer
      anchor="bottom"
      open={open}
      onClose={onClose}
      slotProps={{ paper: { sx: { borderTopLeftRadius: 24, borderTopRightRadius: 24, maxWidth: 560, mx: "auto", maxHeight: "92dvh" } } }}
    >
      <Box sx={{ p: 2.5, pb: "calc(20px + env(safe-area-inset-bottom))" }}>
        <Box sx={{ width: 36, height: 4, borderRadius: 2, bgcolor: "divider", mx: "auto", mb: 2 }} />

        <ToggleButtonGroup exclusive fullWidth size="small" value={type} onChange={(_, t: ExpenseType | null) => pickType(t)}>
          <ToggleButton value="debit" sx={{ textTransform: "none", borderRadius: 5 }}>
            Spent
          </ToggleButton>
          <ToggleButton value="credit" sx={{ textTransform: "none", borderRadius: 5 }}>
            Received
          </ToggleButton>
        </ToggleButtonGroup>

        {/* the amount — big, number keypad */}
        <Stack direction="row" alignItems="baseline" justifyContent="center" sx={{ my: 2.5 }}>
          <Typography sx={{ fontSize: 34, fontWeight: 600, color: "text.secondary", mr: 0.5 }}>₹</Typography>
          <InputBase
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder="0"
            autoFocus={!expense}
            inputProps={{ inputMode: "decimal", "aria-label": "amount", maxLength: 12, style: { textAlign: "center" } }}
            sx={{ fontSize: 44, fontWeight: 700, width: "7ch", color: type === "debit" ? "error.main" : "success.main" }}
          />
        </Stack>

        <Stack direction="row" flexWrap="wrap" gap={1}>
          {categories.map((c) => (
            <Chip
              key={c}
              label={`${CATEGORY_EMOJI[c] ?? "💸"} ${c}`}
              color={category === c ? "primary" : "default"}
              variant={category === c ? "filled" : "outlined"}
              onClick={() => setCategory(c)}
            />
          ))}
        </Stack>

        <Stack direction="row" spacing={1.5} sx={{ mt: 2.5 }}>
          <TextField
            label="Note"
            placeholder={type === "debit" ? "Lunch with Ravi" : "December salary"}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 500 } }}
            size="small"
            fullWidth
          />
          <TextField
            type="date"
            label="Day"
            value={day}
            onChange={(e) => e.target.value && setDay(e.target.value)}
            size="small"
            slotProps={{ inputLabel: { shrink: true } }}
            sx={{ minWidth: 150 }}
          />
        </Stack>

        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}

        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 2.5 }}>
          {expense ? (
            <Button color="error" disabled={saving} onClick={() => void remove()} sx={{ textTransform: "none" }}>
              {confirmDelete ? "Tap again to delete" : "Delete"}
            </Button>
          ) : (
            <Button onClick={onClose} sx={{ textTransform: "none" }}>
              Cancel
            </Button>
          )}
          <Button
            variant="contained"
            disableElevation
            disabled={!valid || saving}
            onClick={() => void save()}
            sx={{ borderRadius: 5, px: 4, textTransform: "none" }}
          >
            {expense ? "Save" : "Add"}
          </Button>
        </Stack>
      </Box>
    </Drawer>
  );
}
