import { useCallback, useEffect, useState } from "react";
import { Alert, Box, ButtonBase, Chip, Fab, Portal, Skeleton, Stack, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import { usePageHeader } from "../../layouts/header";
import { useSmoothNavigate } from "../../lib/useSmoothNavigate";
import { listVault, vaultSummary, type Folder, type VaultDoc, type VaultSummary } from "./api";
import { setCustomFolders, useFolders } from "./folders";
import FoldersSheet from "./FoldersSheet";
import VaultDocSheet from "./VaultDocSheet";
import { expiryChip } from "./expiry";

/**
 * 🗂️ Documents vault (Wave 7, N8): ID cards, certificates, insurance, vehicle & property papers —
 * encrypted, in folders, with expiry reminders. Never sent to the AI.
 */
export default function VaultPage() {
  const navigate = useSmoothNavigate();
  const [folder, setFolder] = useState<Folder | undefined>();
  const [docs, setDocs] = useState<VaultDoc[] | null>(null);
  const [summary, setSummary] = useState<VaultSummary | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState(false);
  const { all, emojiOf } = useFolders();

  usePageHeader({ title: "Vault" }, []);

  const load = useCallback(async () => {
    setError("");
    try {
      const s = await vaultSummary();
      setSummary(s);
      setCustomFolders(s.customFolders ?? []);
      if (s.ready) setDocs(await listVault(folder));
      else setDocs([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't open the vault");
      setDocs([]);
    }
  }, [folder]);
  useEffect(() => {
    void load();
  }, [load]);

  const total = summary ? Object.values(summary.folders).reduce((n, c) => n + (c ?? 0), 0) : 0;

  return (
    <Box sx={{ maxWidth: 720, mx: "auto", pb: 12 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5, px: 0.5, color: "text.secondary" }}>
        <LockOutlinedIcon fontSize="small" />
        <Typography variant="body2">Encrypted · never sent to the AI</Typography>
      </Stack>

      {summary && !summary.ready && (
        <Alert severity="info" sx={{ mb: 2 }}>
          The vault isn't switched on yet — its encryption key still needs to be set up (one-time step).
        </Alert>
      )}
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {/* ⏰ expiring soon */}
      {!!summary?.expiringSoon.length && (
        <Box sx={{ mb: 2, p: 1.5, borderRadius: 4, border: 1, borderColor: "warning.main" }}>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            ⏰ Expiring soon
          </Typography>
          {summary.expiringSoon.map((d) => {
            const c = expiryChip(d.expiresAt);
            return (
              <ButtonBase key={d._id} onClick={() => navigate(`/dashboard/vault/${d._id}`)} sx={{ display: "flex", width: "100%", justifyContent: "space-between", py: 0.5, borderRadius: 2 }}>
                <Typography variant="body2">
                  {emojiOf(d.folder)} {d.title}
                </Typography>
                {c && <Chip size="small" color={c.color} label={c.label} />}
              </ButtonBase>
            );
          })}
        </Box>
      )}

      {/* 📁 folders */}
      <Stack direction="row" spacing={1} sx={{ mb: 2, overflowX: "auto", pb: 0.5, scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } }}>
        <Chip label={`All · ${total}`} color={!folder ? "primary" : "default"} variant={!folder ? "filled" : "outlined"} onClick={() => setFolder(undefined)} sx={{ flexShrink: 0 }} />
        {all.map((f) => (
          <Chip
            key={f}
            label={`${emojiOf(f)} ${f}${summary?.folders[f] ? ` · ${summary.folders[f]}` : ""}`}
            color={folder === f ? "primary" : "default"}
            variant={folder === f ? "filled" : "outlined"}
            onClick={() => setFolder(folder === f ? undefined : f)}
            sx={{ flexShrink: 0 }}
          />
        ))}
        {summary?.ready && <Chip label="＋ Folder" variant="outlined" onClick={() => setManaging(true)} sx={{ flexShrink: 0, borderStyle: "dashed" }} />}
      </Stack>

      {docs === null ? (
        <Stack spacing={1}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} variant="rounded" height={64} />
          ))}
        </Stack>
      ) : !docs.length ? (
        <Box sx={{ textAlign: "center", py: 6, color: "text.secondary" }}>
          <Typography sx={{ fontSize: 40 }}>🗂️</Typography>
          <Typography>{folder ? `Nothing in ${folder} yet.` : "Your vault is empty."}</Typography>
          <Typography variant="body2">Tap + to add an ID card, certificate, policy…</Typography>
        </Box>
      ) : (
        <Box sx={{ borderRadius: 4, border: 1, borderColor: "divider", overflow: "hidden" }}>
          {docs.map((d, i) => {
            const c = expiryChip(d.expiresAt);
            return (
              <ButtonBase
                key={d._id}
                onClick={() => navigate(`/dashboard/vault/${d._id}`)}
                sx={{ display: "flex", width: "100%", textAlign: "left", gap: 1.5, px: 1.5, py: 1.25, borderTop: i ? 1 : 0, borderColor: "divider" }}
              >
                <Box sx={{ width: 42, height: 42, borderRadius: 2, bgcolor: "surface.main", display: "grid", placeItems: "center", fontSize: 22, flexShrink: 0 }}>{emojiOf(d.folder)}</Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography noWrap sx={{ fontWeight: 600 }}>
                    {d.title}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {d.folder} · {d.files.length ? `${d.files.length} file${d.files.length > 1 ? "s" : ""}` : "no file yet"}
                  </Typography>
                </Box>
                {c && <Chip size="small" color={c.color} variant={c.color === "default" ? "outlined" : "filled"} label={c.label} />}
              </ButtonBase>
            );
          })}
        </Box>
      )}

      {summary?.ready && (
        <Portal>
          <Fab color="primary" aria-label="add document" onClick={() => setAdding(true)} sx={{ position: "fixed", right: 16, bottom: { xs: "calc(16px + max(var(--bottom-nav, 0px), env(safe-area-inset-bottom)))", md: 24 } }}>
            <AddIcon />
          </Fab>
        </Portal>
      )}
      <FoldersSheet open={managing} onClose={() => setManaging(false)} onSaved={() => void load()} />
      <VaultDocSheet open={adding} onClose={() => setAdding(false)} onSaved={(d) => navigate(`/dashboard/vault/${d._id}`)} />
    </Box>
  );
}
