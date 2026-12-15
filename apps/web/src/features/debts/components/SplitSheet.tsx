import { useEffect, useState } from "react";
import { Alert, Box, Button, Chip, Drawer, FormControlLabel, InputBase, Stack, Switch, TextField, Typography } from "@mui/material";
import ContactsOutlinedIcon from "@mui/icons-material/ContactsOutlined";
import { useBackButton } from "../../../lib/useBackButton";
import { money } from "../../expenses/types";
import { splitBill } from "../api";
import { contactsHelp, contactsSupported, pickContacts } from "../contacts";
import type { DebtPerson } from "../types";

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
  /** spending categories for "my share" */
  categories: string[];
  emojiFor: (c: string) => string;
};

/**
 * 🍽️ Split a bill I paid: total + friends → each friend owes me their share,
 * my own share can go into Expenses.
 */
export default function SplitSheet({ open, onClose, onSaved, categories, emojiFor }: Props) {
  const [total, setTotal] = useState("");
  const [people, setPeople] = useState<DebtPerson[]>([]);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  const [includeMe, setIncludeMe] = useState(true);
  const [logMyShare, setLogMyShare] = useState(true);
  const [category, setCategory] = useState("Food");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [tip, setTip] = useState("");
  useBackButton(open, onClose);

  useEffect(() => {
    if (!open) return;
    setTotal("");
    setPeople([]);
    setDraft("");
    setNote("");
    setIncludeMe(true);
    setLogMyShare(true);
    setCategory("Food");
    setError("");
    setTip("");
    setSaving(false);
  }, [open]);

  const value = Number(total);
  const heads = people.length + (includeMe ? 1 : 0);
  const share = heads && value > 0 ? Math.floor((value / heads) * 100) / 100 : 0;
  const valid = value > 0 && /^\d+(\.\d{1,2})?$/.test(total.trim()) && people.length > 0;

  const add = (list: DebtPerson[]) =>
    setPeople((cur) => [...cur, ...list.filter((p) => !cur.some((c) => c.name.toLowerCase() === p.name.toLowerCase()))].slice(0, 30));

  async function save() {
    if (!valid) return;
    setSaving(true);
    setError("");
    try {
      const r = await splitBill({ total: value, people, includeMe, logMyShare, category, note: note.trim() || undefined });
      onSaved(`Split done — ${people.length === 1 ? people[0].name : `${people.length} people`} owe${people.length === 1 ? "s" : ""} you ${money(r.share)} each`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't split");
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
        <Typography variant="h6" sx={{ fontWeight: 600 }}>
          Split a bill you paid
        </Typography>

        <Stack direction="row" alignItems="baseline" justifyContent="center" sx={{ my: 1.5 }}>
          <Typography sx={{ fontSize: 30, fontWeight: 600, color: "text.secondary", mr: 0.5 }}>₹</Typography>
          <InputBase
            value={total}
            onChange={(e) => setTotal(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder="Total"
            autoFocus
            inputProps={{ inputMode: "decimal", "aria-label": "total", maxLength: 12, style: { textAlign: "center" } }}
            sx={{ fontSize: 38, fontWeight: 700, width: "7ch" }}
          />
        </Stack>

        <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
          With
        </Typography>
        <Stack direction="row" flexWrap="wrap" gap={1}>
          {people.map((p) => (
            <Chip key={p.name} label={p.name} onDelete={() => setPeople((cur) => cur.filter((c) => c !== p))} />
          ))}
        </Stack>
        <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
          <TextField
            size="small"
            fullWidth
            placeholder="Name, then Enter"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && draft.trim()) {
                add([{ name: draft.trim().slice(0, 60) }]);
                setDraft("");
              }
            }}
          />
          {draft.trim() ? (
            <Button
              onClick={() => {
                add([{ name: draft.trim().slice(0, 60) }]);
                setDraft("");
              }}
              sx={{ textTransform: "none" }}
            >
              Add
            </Button>
          ) : (
            <Button
              variant="outlined"
              onClick={async () => (contactsSupported() ? add(await pickContacts(true)) : setTip(contactsHelp()))}
              startIcon={<ContactsOutlinedIcon />}
              sx={{ textTransform: "none", whiteSpace: "nowrap", borderRadius: 5 }}
            >
              Contacts
            </Button>
          )}
        </Stack>
        {tip && (
          <Alert severity="info" onClose={() => setTip("")} sx={{ mt: 1 }}>
            {tip}
          </Alert>
        )}

        <FormControlLabel
          sx={{ mt: 1.5 }}
          control={<Switch checked={includeMe} onChange={(e) => setIncludeMe(e.target.checked)} />}
          label="I had a share too"
        />
        {includeMe && (
          <>
            <FormControlLabel control={<Switch checked={logMyShare} onChange={(e) => setLogMyShare(e.target.checked)} />} label="Add my share to Expenses" />
            {logMyShare && (
              <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 0.5 }}>
                {categories.map((c) => (
                  <Chip
                    key={c}
                    size="small"
                    label={`${emojiFor(c)} ${c}`}
                    color={category === c ? "primary" : "default"}
                    variant={category === c ? "filled" : "outlined"}
                    onClick={() => setCategory(c)}
                  />
                ))}
              </Stack>
            )}
          </>
        )}

        <TextField label="What for?" placeholder="Dinner at Paradise" value={note} onChange={(e) => setNote(e.target.value)} size="small" fullWidth sx={{ mt: 2 }} />

        {share > 0 && people.length > 0 && (
          <Alert severity="info" icon={false} sx={{ mt: 2 }}>
            {heads} ways → each {people.length === 1 ? "person" : "friend"} owes you <b>{money(share)}</b>
            {includeMe ? ` · your share ${money(Math.round((value - share * people.length) * 100) / 100)}` : ""}
          </Alert>
        )}
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}

        <Stack direction="row" justifyContent="space-between" sx={{ mt: 2.5 }}>
          <Button onClick={onClose} sx={{ textTransform: "none" }}>
            Cancel
          </Button>
          <Button variant="contained" disableElevation disabled={!valid || saving} onClick={() => void save()} sx={{ borderRadius: 5, px: 4, textTransform: "none" }}>
            Split
          </Button>
        </Stack>
      </Box>
    </Drawer>
  );
}
