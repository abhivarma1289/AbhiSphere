import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Drawer,
  IconButton,
  InputBase,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import ContactsOutlinedIcon from "@mui/icons-material/ContactsOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import { useBackButton } from "../../../lib/useBackButton";
import { money } from "../../expenses/types";
import { createDebt, deleteDebt, removeDebtPayment, updateDebt } from "../api";
import { contactsHelp, contactsSupported, pickContacts } from "../contacts";
import type { Debt, DebtDirection } from "../types";

type Props = {
  open: boolean;
  debt?: Debt; // set → edit
  initialDirection?: DebtDirection;
  onClose: () => void;
  onSaved: () => void;
};

const pad = (n: number) => String(n).padStart(2, "0");
const dayInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return dayInput(d);
};
const addMonths = (n: number) => {
  const d = new Date();
  d.setMonth(d.getMonth() + n);
  return dayInput(d);
};
/** "2027-01-15" → 9 AM that day, my time */
const dueIso = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 9).toISOString();
};

const QUICK_DUE = [
  ["1 week", () => addDays(7)],
  ["2 weeks", () => addDays(14)],
  ["1 month", () => addMonths(1)],
  ["3 months", () => addMonths(3)],
] as const;

/** 🤝 "I borrowed / I lent" — who (type or pick from contacts) · how much · return by · note. Edit shows repayments too. */
export default function DebtSheet({ open, debt, initialDirection = "borrowed", onClose, onSaved }: Props) {
  const [direction, setDirection] = useState<DebtDirection>(initialDirection);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState(""); // "" = no date
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const [tip, setTip] = useState(""); // no contact picker on this phone → how to get it
  useBackButton(open, onClose);

  useEffect(() => {
    if (!open) return;
    setDirection(debt?.direction ?? initialDirection);
    setName(debt?.person.name ?? "");
    setPhone(debt?.person.phone ?? "");
    setAmount(debt ? String(debt.amount) : "");
    setDue(debt?.dueAt ? dayInput(new Date(debt.dueAt)) : "");
    setNote(debt?.note ?? "");
    setConfirmDelete(false);
    setTip("");
    setError("");
    setSaving(false);
  }, [open, debt, initialDirection]);

  const value = Number(amount);
  const valid = !!name.trim() && /^\d+(\.\d{1,2})?$/.test(amount.trim()) && value > 0;

  async function fromContacts() {
    if (!contactsSupported()) return setTip(contactsHelp());
    const [p] = await pickContacts(false);
    if (!p) return;
    setName(p.name);
    setPhone(p.phone ?? "");
  }

  async function save() {
    if (!valid) return;
    setSaving(true);
    setError("");
    try {
      const input = {
        direction,
        person: { name: name.trim(), phone: phone.trim() || undefined },
        amount: value,
        dueAt: due ? dueIso(due) : null,
        note: note.trim(),
      };
      if (debt) await updateDebt(debt._id, input);
      else await createDebt(input);
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
      setSaving(false);
    }
  }

  async function remove() {
    if (!debt) return;
    if (!confirmDelete) return setConfirmDelete(true);
    setSaving(true);
    try {
      await deleteDebt(debt._id);
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
      setSaving(false);
    }
  }

  async function undoPayment(paymentId: string) {
    if (!debt) return;
    try {
      await removeDebtPayment(debt._id, paymentId);
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't remove it");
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

        <ToggleButtonGroup exclusive fullWidth size="small" value={direction} onChange={(_, d: DebtDirection | null) => d && setDirection(d)}>
          <ToggleButton value="borrowed" sx={{ textTransform: "none" }}>
            I borrowed
          </ToggleButton>
          <ToggleButton value="lent" sx={{ textTransform: "none" }}>
            I lent
          </ToggleButton>
        </ToggleButtonGroup>

        {/* who */}
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 2 }}>
          <TextField
            label={direction === "borrowed" ? "From whom?" : "To whom?"}
            value={name}
            onChange={(e) => setName(e.target.value)}
            size="small"
            fullWidth
            autoFocus={!debt}
            slotProps={{ htmlInput: { maxLength: 60 } }}
          />
          <Button variant="outlined" onClick={() => void fromContacts()} startIcon={<ContactsOutlinedIcon />} sx={{ textTransform: "none", whiteSpace: "nowrap", borderRadius: 5 }}>
            Contacts
          </Button>
        </Stack>
        {tip && (
          <Alert severity="info" onClose={() => setTip("")} sx={{ mt: 1 }}>
            {tip}
          </Alert>
        )}
        {/* 📞 optional — lets you send a WhatsApp reminder for money they owe you */}
        <TextField
          label="Phone (optional — for WhatsApp reminders)"
          value={phone}
          onChange={(e) => setPhone(e.target.value.replace(/[^\d+ -]/g, ""))}
          size="small"
          fullWidth
          slotProps={{ htmlInput: { inputMode: "tel", maxLength: 30 } }}
          sx={{ mt: 1.5 }}
        />

        {/* how much */}
        <Stack direction="row" alignItems="baseline" justifyContent="center" sx={{ my: 2 }}>
          <Typography sx={{ fontSize: 30, fontWeight: 600, color: "text.secondary", mr: 0.5 }}>₹</Typography>
          <InputBase
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder="0"
            inputProps={{ inputMode: "decimal", "aria-label": "amount", maxLength: 12, style: { textAlign: "center" } }}
            sx={{ fontSize: 40, fontWeight: 700, width: "7ch", color: direction === "borrowed" ? "error.main" : "success.main" }}
          />
        </Stack>

        {/* return by */}
        <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
          {direction === "borrowed" ? "Give it back by" : "Get it back by"}
        </Typography>
        <Stack direction="row" flexWrap="wrap" gap={1}>
          <Chip label="No date" color={!due ? "primary" : "default"} variant={!due ? "filled" : "outlined"} onClick={() => setDue("")} />
          {QUICK_DUE.map(([label, fn]) => (
            <Chip key={label} label={label} variant="outlined" onClick={() => setDue(fn())} />
          ))}
        </Stack>
        <TextField
          type="date"
          size="small"
          label="Date"
          value={due}
          onChange={(e) => setDue(e.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
          sx={{ mt: 1.5, minWidth: 180 }}
        />

        <TextField
          label="Note"
          placeholder="e.g. for the bike repair"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          size="small"
          fullWidth
          slotProps={{ htmlInput: { maxLength: 500 } }}
          sx={{ mt: 2 }}
        />

        {/* repayments so far (edit) */}
        {!!debt?.payments.length && (
          <Box sx={{ mt: 2.5 }}>
            <Typography variant="subtitle2" color="text.secondary">
              Paid back {money(debt.paid)} of {money(debt.amount)}
            </Typography>
            {debt.payments.map((p) => (
              <Stack key={p._id} direction="row" alignItems="center" justifyContent="space-between">
                <Typography variant="body2">
                  {new Date(p.date).toLocaleDateString(undefined, { day: "numeric", month: "short" })} · {money(p.amount)}
                  {p.note ? ` · ${p.note}` : ""}
                </Typography>
                <IconButton size="small" aria-label="remove payment" onClick={() => void undoPayment(p._id)}>
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </Stack>
            ))}
          </Box>
        )}

        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}

        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 2.5 }}>
          {debt ? (
            <Button color="error" disabled={saving} onClick={() => void remove()} sx={{ textTransform: "none" }}>
              {confirmDelete ? "Tap again to delete" : "Delete"}
            </Button>
          ) : (
            <Button onClick={onClose} sx={{ textTransform: "none" }}>
              Cancel
            </Button>
          )}
          <Button variant="contained" disableElevation disabled={!valid || saving} onClick={() => void save()} sx={{ borderRadius: 5, px: 4, textTransform: "none" }}>
            {debt ? "Save" : "Add"}
          </Button>
        </Stack>
      </Box>
    </Drawer>
  );
}
