import { useEffect, useState } from "react";
import { Alert, Box, Button, Chip, Drawer, InputBase, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { useBackButton } from "../../../lib/useBackButton";
import { createExpense, deleteExpense, updateExpense } from "../api";
import type { Expense, ExpenseType } from "../types";

type Props = {
  open: boolean;
  /** set → edit this entry · undefined → add a new one */
  expense?: Expense;
  onClose: () => void;
  onSaved: () => void;
  /** built-in + my own categories for spending / money in */
  categoriesFor: (type: ExpenseType) => string[];
  emojiFor: (category: string) => string;
  /** my banks / cards */
  accounts: string[];
  /** "+ New category" → opens the settings sheet */
  onManage?: () => void;
};

import { toLocalInput } from "../../notes/todoUtils";

/**
 * 💸 Add / edit one entry — a bottom sheet with a BIG amount (number keypad on phones),
 * Spent / Received, category chips, a note and the day.
 */
export default function ExpenseSheet({ open, expense, onClose, onSaved, categoriesFor, emojiFor, accounts, onManage }: Props) {
  const [type, setType] = useState<ExpenseType>("debit");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Food");
  const [note, setNote] = useState("");
  const [account, setAccount] = useState("");
  const [when, setWhen] = useState(toLocalInput(new Date().toISOString())); // "2026-12-15T18:45" local
  // statement entries often have only a DAY (the statement prints no time) → show a date until you add a time
  const [dayOnly, setDayOnly] = useState(false);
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
    setAccount(expense?.account ?? "");
    setWhen(toLocalInput(expense?.date ?? new Date().toISOString()));
    setDayOnly(!!expense?.noTime);
    setConfirmDelete(false);
    setError("");
    setSaving(false);
  }, [open, expense]);

  const value = Number(amount);
  const valid = amount.trim() !== "" && Number.isFinite(value) && value > 0 && /^\d+(\.\d{1,2})?$/.test(amount.trim());
  const listed = categoriesFor(type);
  const categories = listed.includes(category) ? listed : [...listed, category]; // an old / removed category still shows

  function pickType(t: ExpenseType | null) {
    if (!t) return;
    setType(t);
    const list = categoriesFor(t);
    if (!list.includes(category)) setCategory(t === "debit" ? "Food" : "Salary");
  }

  async function save() {
    if (!valid) return;
    setSaving(true);
    setError("");
    try {
      const base = { type, amount: value, category, note: note.trim(), account };
      // day only → midday of that day (never shown), and the server keeps it marked "no time"
      const date = new Date(dayOnly ? `${when.slice(0, 10)}T12:00` : when).toISOString();
      if (expense) {
        const moved = when !== toLocalInput(expense.date) || dayOnly !== !!expense.noTime;
        await updateExpense(expense._id, moved ? { ...base, date, noTime: dayOnly } : base);
      } else await createExpense({ ...base, date, noTime: dayOnly });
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
              label={`${emojiFor(c)} ${c}`}
              color={category === c ? "primary" : "default"}
              variant={category === c ? "filled" : "outlined"}
              onClick={() => setCategory(c)}
            />
          ))}
          {onManage && <Chip label="＋ New" variant="outlined" onClick={onManage} />}
        </Stack>

        {/* 🏦 which bank / card (optional) */}
        {accounts.length > 0 && (
          <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 2 }}>
            {["", ...accounts].map((a) => (
              <Chip
                key={a || "none"}
                size="small"
                label={a ? `🏦 ${a}` : "No bank"}
                color={account === a ? "primary" : "default"}
                variant={account === a ? "filled" : "outlined"}
                onClick={() => setAccount(a)}
              />
            ))}
          </Stack>
        )}

        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mt: 2.5 }}>
          <TextField
            label="Note"
            placeholder={type === "debit" ? "Lunch with Ravi" : "December salary"}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 500 } }}
            size="small"
            fullWidth
          />
          {dayOnly ? (
            <Stack direction="row" spacing={1} alignItems="center">
              <TextField
                type="date"
                label="Day"
                value={when.slice(0, 10)}
                onChange={(e) => e.target.value && setWhen(`${e.target.value}T${when.slice(11, 16) || "12:00"}`)}
                size="small"
                helperText="The statement had no time"
                slotProps={{ inputLabel: { shrink: true } }}
                sx={{ minWidth: 150 }}
              />
              <Button
                size="small"
                onClick={() => {
                  setDayOnly(false);
                  setWhen(`${when.slice(0, 10)}T${toLocalInput(new Date().toISOString()).slice(11, 16)}`);
                }}
                sx={{ textTransform: "none", whiteSpace: "nowrap", mb: 2.5 }}
              >
                + Add time
              </Button>
            </Stack>
          ) : (
            <TextField
              type="datetime-local"
              label="When"
              value={when}
              onChange={(e) => e.target.value && setWhen(e.target.value)}
              size="small"
              slotProps={{ inputLabel: { shrink: true } }}
              sx={{ minWidth: 210 }}
            />
          )}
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
