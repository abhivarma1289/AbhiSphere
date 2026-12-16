import { useState } from "react";
import { Box, Button, Chip, Drawer, IconButton, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { useBackButton } from "../../../lib/useBackButton";
import type { CustomCategory, ExpenseSettings } from "../types";
import { deleteAllExpenses } from "../api";

type Props = {
  open: boolean;
  onClose: () => void;
  settings: ExpenseSettings;
  onSave: (patch: Partial<ExpenseSettings>) => Promise<void>;
  /** after "Delete all expenses" */
  onDeletedAll?: (count: number) => void;
};

const EMOJIS = ["🏷️", "🐶", "🏋️", "💄", "🎮", "☕", "🍺", "🚗", "🏍️", "👶", "🎓", "💇", "🧹", "📦", "🙏", "💰", "📈", "🎁"];

/** ⚙️ My own categories (with an emoji) and my banks / cards. */
export default function ExpenseSettingsSheet({ open, onClose, settings, onSave, onDeletedAll }: Props) {
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("🏷️");
  const [type, setType] = useState<CustomCategory["type"]>("debit");
  const [account, setAccount] = useState("");
  const [busy, setBusy] = useState(false);
  const [wipe, setWipe] = useState(""); // type DELETE to delete everything
  const [wipeOpen, setWipeOpen] = useState(false);
  useBackButton(open, onClose);

  async function run(patch: Partial<ExpenseSettings>) {
    setBusy(true);
    try {
      await onSave(patch);
    } finally {
      setBusy(false);
    }
  }

  async function addCategory() {
    const n = name.trim();
    if (!n) return;
    await run({ categories: [...settings.categories, { name: n, emoji, type }] });
    setName("");
    setEmoji("🏷️");
  }

  async function addAccount() {
    const a = account.trim();
    if (!a) return;
    await run({ accounts: [...settings.accounts, a] });
    setAccount("");
  }

  return (
    <Drawer
      anchor="bottom"
      open={open}
      onClose={onClose}
      slotProps={{ paper: { sx: { borderTopLeftRadius: 24, borderTopRightRadius: 24, maxWidth: 560, mx: "auto", maxHeight: "90dvh" } } }}
    >
      <Box sx={{ p: 2.5, pb: "calc(20px + env(safe-area-inset-bottom))" }}>
        <Box sx={{ width: 36, height: 4, borderRadius: 2, bgcolor: "divider", mx: "auto", mb: 2 }} />

        <Typography variant="h6" sx={{ fontWeight: 600 }}>
          My categories
        </Typography>
        <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 1.25 }}>
          {settings.categories.length === 0 && (
            <Typography variant="body2" color="text.secondary">
              None yet — add your own below (e.g. 🐶 Pets, 🏋️ Gym).
            </Typography>
          )}
          {settings.categories.map((c) => (
            <Chip
              key={c.name}
              label={`${c.emoji} ${c.name}${c.type === "credit" ? " · in" : c.type === "both" ? " · in/out" : ""}`}
              onDelete={busy ? undefined : () => void run({ categories: settings.categories.filter((x) => x.name !== c.name) })}
            />
          ))}
        </Stack>

        <Stack direction="row" flexWrap="wrap" gap={0.5} sx={{ mt: 2 }}>
          {EMOJIS.map((e) => (
            <IconButton key={e} size="small" onClick={() => setEmoji(e)} sx={{ fontSize: 20, bgcolor: e === emoji ? "action.selected" : "transparent" }}>
              {e}
            </IconButton>
          ))}
        </Stack>
        <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
          <TextField
            size="small"
            fullWidth
            label={`${emoji} New category`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void addCategory()}
            slotProps={{ htmlInput: { maxLength: 30 } }}
          />
          <Button variant="contained" disableElevation disabled={!name.trim() || busy} onClick={() => void addCategory()} sx={{ textTransform: "none", borderRadius: 5 }}>
            Add
          </Button>
        </Stack>
        <ToggleButtonGroup exclusive size="small" value={type} onChange={(_, t: CustomCategory["type"] | null) => t && setType(t)} sx={{ mt: 1 }}>
          <ToggleButton value="debit" sx={{ textTransform: "none" }}>
            For spending
          </ToggleButton>
          <ToggleButton value="credit" sx={{ textTransform: "none" }}>
            For money in
          </ToggleButton>
          <ToggleButton value="both" sx={{ textTransform: "none" }}>
            Both
          </ToggleButton>
        </ToggleButtonGroup>

        <Typography variant="h6" sx={{ fontWeight: 600, mt: 3.5 }}>
          My banks & cards
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Pick one when you import a statement or add an entry → see spending per bank.
        </Typography>
        <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 1.25 }}>
          {settings.accounts.map((a) => (
            <Chip key={a} label={`🏦 ${a}`} onDelete={busy ? undefined : () => void run({ accounts: settings.accounts.filter((x) => x !== a) })} />
          ))}
        </Stack>
        <Stack direction="row" spacing={1} sx={{ mt: 1.25 }}>
          <TextField
            size="small"
            fullWidth
            label="e.g. HDFC Savings, ICICI Credit Card"
            value={account}
            onChange={(e) => setAccount(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void addAccount()}
            slotProps={{ htmlInput: { maxLength: 40 } }}
          />
          <Button variant="contained" disableElevation disabled={!account.trim() || busy} onClick={() => void addAccount()} sx={{ textTransform: "none", borderRadius: 5 }}>
            Add
          </Button>
        </Stack>
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
          Removing a bank or category here doesn't change entries that already use it.
        </Typography>

        {/* 🗑️ start fresh */}
        <Box sx={{ mt: 3.5, p: 1.5, borderRadius: 3, border: 1, borderColor: "error.main" }}>
          <Typography sx={{ fontWeight: 600, color: "error.main" }}>Start fresh</Typography>
          <Typography variant="body2" color="text.secondary">
            Deletes ALL your expenses (typed, imported, synced). Lend & borrow, notes and learned categories stay. Auto-sync can bring your bank alerts back.
          </Typography>
          {!wipeOpen ? (
            <Button color="error" onClick={() => setWipeOpen(true)} sx={{ mt: 1, textTransform: "none" }}>
              Delete all expenses…
            </Button>
          ) : (
            <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
              <TextField size="small" fullWidth placeholder="Type DELETE" value={wipe} onChange={(e) => setWipe(e.target.value)} />
              <Button
                color="error"
                variant="contained"
                disableElevation
                disabled={wipe !== "DELETE" || busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const r = await deleteAllExpenses();
                    setWipe("");
                    setWipeOpen(false);
                    onDeletedAll?.(r.deleted);
                    onClose();
                  } finally {
                    setBusy(false);
                  }
                }}
                sx={{ textTransform: "none", whiteSpace: "nowrap" }}
              >
                Delete all
              </Button>
            </Stack>
          )}
        </Box>

        <Stack direction="row" justifyContent="flex-end" sx={{ mt: 2 }}>
          <IconButton onClick={onClose} aria-label="close">
            <CloseIcon />
          </IconButton>
        </Stack>
      </Box>
    </Drawer>
  );
}
