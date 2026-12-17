import { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, Chip, Drawer, Stack, TextField, Typography } from "@mui/material";
import AttachFileIcon from "@mui/icons-material/AttachFile";
import { useBackButton } from "../../lib/useBackButton";
import { addVaultFile, createVaultDoc, updateVaultDoc, type Folder, type VaultDoc } from "./api";
import { useFolders } from "./folders";
import FoldersSheet from "./FoldersSheet";

const day = (iso?: string) => (iso ? iso.slice(0, 10) : "");
/** "2030-05-01" → 9 AM that day (my time) — expiry reminders arrive at a sensible hour */
const at9 = (d: string) => {
  const [y, m, dd] = d.split("-").map(Number);
  return new Date(y, m - 1, dd, 9).toISOString();
};

/** ➕ / ✏️ a vault document: title · folder · number · dates · notes · photos / PDFs */
export default function VaultDocSheet({ open, doc, onClose, onSaved }: { open: boolean; doc?: VaultDoc; onClose: () => void; onSaved: (d: VaultDoc) => void }) {
  const [title, setTitle] = useState("");
  const [folder, setFolder] = useState<Folder>("Identity");
  const [number, setNumber] = useState("");
  const [issued, setIssued] = useState("");
  const [expires, setExpires] = useState("");
  const [notes, setNotes] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pick = useRef<HTMLInputElement>(null);
  const [newFolder, setNewFolder] = useState(false);
  const { all, emojiOf } = useFolders();
  useBackButton(open, onClose);

  useEffect(() => {
    if (!open) return;
    setTitle(doc?.title ?? "");
    setFolder(doc?.folder ?? "Identity");
    setNumber(doc?.number ?? "");
    setIssued(day(doc?.issuedAt));
    setExpires(day(doc?.expiresAt));
    setNotes(doc?.notes ?? "");
    setFiles([]);
    setError("");
    setSaving(false);
  }, [open, doc]);

  async function save() {
    if (!title.trim()) return;
    setSaving(true);
    setError("");
    try {
      const input = { title: title.trim(), folder, number, notes, issuedAt: issued ? at9(issued) : null, expiresAt: expires ? at9(expires) : null };
      let saved = doc ? await updateVaultDoc(doc._id, input) : await createVaultDoc(input);
      for (const f of files) saved = await addVaultFile(saved._id, f); // each file encrypted on the server before it's stored
      onSaved(saved);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
      setSaving(false);
    }
  }

  return (
    <Drawer anchor="bottom" open={open} onClose={onClose} slotProps={{ paper: { sx: { borderTopLeftRadius: 24, borderTopRightRadius: 24, maxWidth: 560, mx: "auto", maxHeight: "92dvh" } } }}>
      <Box sx={{ p: 2.5, pb: "calc(20px + env(safe-area-inset-bottom))" }}>
        <Box sx={{ width: 36, height: 4, borderRadius: 2, bgcolor: "divider", mx: "auto", mb: 2 }} />
        <TextField label="Document" placeholder="e.g. PAN card, Car RC, Health insurance" value={title} onChange={(e) => setTitle(e.target.value)} fullWidth size="small" autoFocus={!doc} slotProps={{ htmlInput: { maxLength: 120 } }} />
        <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 1.5 }}>
          {all.map((f) => (
            <Chip key={f} label={`${emojiOf(f)} ${f}`} color={folder === f ? "primary" : "default"} variant={folder === f ? "filled" : "outlined"} onClick={() => setFolder(f)} />
          ))}
          <Chip label="＋ New folder" variant="outlined" onClick={() => setNewFolder(true)} sx={{ borderStyle: "dashed" }} />
        </Stack>
        <TextField label="Number (encrypted)" placeholder="e.g. ABCDE1234F" value={number} onChange={(e) => setNumber(e.target.value)} fullWidth size="small" sx={{ mt: 2 }} slotProps={{ htmlInput: { maxLength: 100, autoComplete: "off" } }} />
        <Stack direction="row" spacing={1.5} sx={{ mt: 2 }}>
          <TextField type="date" label="Issued" value={issued} onChange={(e) => setIssued(e.target.value)} size="small" fullWidth slotProps={{ inputLabel: { shrink: true } }} />
          <TextField type="date" label="Expires" value={expires} onChange={(e) => setExpires(e.target.value)} size="small" fullWidth slotProps={{ inputLabel: { shrink: true } }} helperText={expires ? "Reminders 30, 7, 1 day before" : " "} />
        </Stack>
        <TextField label="Notes (encrypted)" value={notes} onChange={(e) => setNotes(e.target.value)} fullWidth size="small" multiline minRows={2} sx={{ mt: 1 }} slotProps={{ htmlInput: { maxLength: 2000 } }} />

        {/* 📎 photos / scans / PDFs */}
        <input
          ref={pick}
          type="file"
          hidden
          multiple
          accept="application/pdf,image/*,.heic,.heif"
          onChange={(e) => {
            const list = Array.from(e.target.files ?? []).filter((f) => f.size <= 10 * 1024 * 1024);
            setFiles((cur) => [...cur, ...list].slice(0, 10));
            e.target.value = "";
          }}
        />
        <Button startIcon={<AttachFileIcon />} onClick={() => pick.current?.click()} sx={{ mt: 1.5, textTransform: "none" }}>
          Add photo / PDF
        </Button>
        {files.length > 0 && (
          <Stack direction="row" flexWrap="wrap" gap={1}>
            {files.map((f, i) => (
              <Chip key={i} size="small" label={f.name} onDelete={() => setFiles((cur) => cur.filter((_, j) => j !== i))} />
            ))}
          </Stack>
        )}
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
          🔒 Files, number and notes are encrypted before they're stored, and never sent to the AI. Max 10 MB per file.
        </Typography>

        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}
        <Stack direction="row" justifyContent="space-between" sx={{ mt: 2 }}>
          <Button onClick={onClose} sx={{ textTransform: "none" }}>
            Cancel
          </Button>
          <Button variant="contained" disableElevation disabled={!title.trim() || saving} onClick={() => void save()} sx={{ borderRadius: 5, px: 4, textTransform: "none" }}>
            {saving ? (files.length ? "Encrypting…" : "Saving…") : doc ? "Save" : "Add"}
          </Button>
        </Stack>
      </Box>
      <FoldersSheet open={newFolder} onClose={() => setNewFolder(false)} onSaved={(_, added) => added && setFolder(added)} />
    </Drawer>
  );
}
