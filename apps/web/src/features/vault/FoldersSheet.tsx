import { useEffect, useState } from "react";
import { Alert, Box, Button, ButtonBase, Drawer, IconButton, Stack, TextField, Typography } from "@mui/material";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import { useBackButton } from "../../lib/useBackButton";
import { FOLDER_EMOJI, FOLDERS, type CustomFolder } from "./api";
import { saveFolders, useFolders } from "./folders";

/** logo choices — or type / paste any emoji */
const LOGOS = ["📁", "🐶", "🐱", "🧒", "👶", "👪", "💼", "🏢", "✈️", "🌍", "🛂", "🏍️", "📱", "💻", "🧾", "📜", "⚖️", "🏛️", "💳", "💰", "📈", "🪙", "🏥", "💊", "🦷", "👓", "🎫", "🏋️", "🎵", "⭐", "❤️", "🔑"];

/** 📁 your own vault folders: add (name + emoji logo), remove */
export default function FoldersSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved?: (msg: string, added?: string) => void }) {
  const { custom } = useFolders();
  const [list, setList] = useState<CustomFolder[]>([]);
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("📁");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useBackButton(open, onClose);

  useEffect(() => {
    if (!open) return;
    setList(custom);
    setName("");
    setEmoji("📁");
    setError("");
    setSaving(false);
  }, [open, custom]);

  const clean = name.replace(/\s+/g, " ").trim();
  const clash = !!clean && [...FOLDERS, ...list.map((l) => l.name)].some((f) => f.toLowerCase() === clean.toLowerCase());
  const removed = custom.filter((c) => !list.some((l) => l.name === c.name));

  async function save(next: CustomFolder[], added?: string) {
    setSaving(true);
    setError("");
    try {
      const r = await saveFolders(next);
      onSaved?.(added ? `Folder "${added}" added` : r.moved ? `Saved — ${r.moved} document${r.moved > 1 ? "s" : ""} moved to Other` : "Folders saved", added);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
      setSaving(false);
    }
  }

  return (
    <Drawer anchor="bottom" open={open} onClose={onClose} slotProps={{ paper: { sx: { borderTopLeftRadius: 24, borderTopRightRadius: 24, maxWidth: 560, mx: "auto", maxHeight: "92dvh" } } }}>
      <Box sx={{ p: 2.5, pb: "calc(20px + env(safe-area-inset-bottom))" }}>
        <Box sx={{ width: 36, height: 4, borderRadius: 2, bgcolor: "divider", mx: "auto", mb: 2 }} />
        <Typography variant="h6" sx={{ fontWeight: 600 }}>
          Folders
        </Typography>

        {/* ➕ new folder */}
        <Typography variant="subtitle2" color="text.secondary" sx={{ mt: 2, mb: 1 }}>
          New folder
        </Typography>
        <Stack direction="row" spacing={1} alignItems="flex-start">
          <Box sx={{ width: 48, height: 40, borderRadius: 2, bgcolor: "surface.main", display: "grid", placeItems: "center", fontSize: 24, flexShrink: 0 }}>{emoji}</Box>
          <TextField
            size="small"
            fullWidth
            placeholder="e.g. Pets, Kids, Travel, Work"
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={clash}
            helperText={clash ? "That folder already exists" : " "}
            slotProps={{ htmlInput: { maxLength: 30 } }}
          />
        </Stack>
        <Typography variant="caption" color="text.secondary">
          Logo — tap one, or type any emoji:
        </Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(8, 1fr)", gap: 0.5, mt: 0.5 }}>
          {LOGOS.map((l) => (
            <ButtonBase
              key={l}
              onClick={() => setEmoji(l)}
              aria-label={`logo ${l}`}
              sx={{ fontSize: 22, height: 40, borderRadius: 2, border: 2, borderColor: emoji === l ? "primary.main" : "transparent", bgcolor: emoji === l ? "action.selected" : "transparent" }}
            >
              {l}
            </ButtonBase>
          ))}
        </Box>
        <TextField
          size="small"
          placeholder="…or type an emoji 🙂"
          value=""
          onChange={(e) => {
            const v = e.target.value.trim();
            if (!v) return;
            // first emoji / character the user typed (keeps flags, skin tones, ZWJ families together)
            const first = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(v)][0]?.segment;
            if (first) setEmoji(first);
          }}
          sx={{ mt: 1, width: 180 }}
        />
        <Button
          variant="contained"
          disableElevation
          fullWidth
          disabled={!clean || clash || saving || list.length >= 20}
          onClick={() => void save([...list, { name: clean, emoji }], clean)}
          sx={{ mt: 1.5, borderRadius: 5, textTransform: "none" }}
        >
          Add folder {clean ? `"${emoji} ${clean}"` : ""}
        </Button>

        {/* 📁 yours */}
        {!!list.length && (
          <>
            <Typography variant="subtitle2" color="text.secondary" sx={{ mt: 3, mb: 0.5 }}>
              Your folders
            </Typography>
            {list.map((f) => (
              <Stack key={f.name} direction="row" alignItems="center" spacing={1.5} sx={{ py: 0.5 }}>
                <Typography sx={{ fontSize: 22, width: 32, textAlign: "center" }}>{f.emoji}</Typography>
                <Typography sx={{ flex: 1 }}>{f.name}</Typography>
                <IconButton aria-label={`remove ${f.name}`} onClick={() => setList((cur) => cur.filter((c) => c !== f))}>
                  <DeleteOutlineIcon />
                </IconButton>
              </Stack>
            ))}
          </>
        )}
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1.5 }}>
          Built-in: {FOLDERS.map((f) => `${FOLDER_EMOJI[f]} ${f}`).join(" · ")}
        </Typography>

        {!!removed.length && (
          <Alert severity="warning" sx={{ mt: 2 }}>
            Removing {removed.map((r) => `"${r.name}"`).join(", ")} — its documents move to 📁 Other (nothing is deleted).
          </Alert>
        )}
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}
        {!!removed.length && (
          <Stack direction="row" justifyContent="flex-end" spacing={1} sx={{ mt: 2 }}>
            <Button onClick={() => setList(custom)} sx={{ textTransform: "none" }}>
              Undo
            </Button>
            <Button variant="contained" disableElevation disabled={saving} onClick={() => void save(list)} sx={{ borderRadius: 5, textTransform: "none" }}>
              Save
            </Button>
          </Stack>
        )}
      </Box>
    </Drawer>
  );
}
