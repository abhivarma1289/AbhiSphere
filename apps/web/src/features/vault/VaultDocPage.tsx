import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Alert, Box, Button, Chip, CircularProgress, IconButton, Snackbar, Stack, Tooltip, Typography } from "@mui/material";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import VisibilityOffOutlinedIcon from "@mui/icons-material/VisibilityOffOutlined";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import ShareOutlinedIcon from "@mui/icons-material/ShareOutlined";
import DownloadOutlinedIcon from "@mui/icons-material/DownloadOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import PictureAsPdfOutlinedIcon from "@mui/icons-material/PictureAsPdfOutlined";
import { usePageHeader } from "../../layouts/header";
import { useSmoothNavigate } from "../../lib/useSmoothNavigate";
import { deleteVaultDoc, deleteVaultFile, fetchVaultFile, getVaultDoc, type VaultDoc, type VaultFile } from "./api";
import { useFolders } from "./folders";
import VaultDocSheet from "./VaultDocSheet";
import { expiryChip } from "./expiry";

/** 🔓 one file, decrypted into memory → shown / shared / downloaded; the memory copy is dropped on leave */
function FileTile({ docId, f, onDelete, onToast }: { docId: string; f: VaultFile; onDelete: () => void; onToast: (m: string) => void }) {
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [confirm, setConfirm] = useState(false);
  const urlRef = useRef("");
  const isImage = f.mimeType.startsWith("image/") && f.mimeType !== "image/heic" && f.mimeType !== "image/heif";

  useEffect(() => {
    let alive = true;
    fetchVaultFile(docId, f)
      .then((file) => {
        if (!alive) return;
        const u = URL.createObjectURL(file);
        urlRef.current = u;
        setFile(file);
        setUrl(u);
      })
      .catch(() => onToast("Couldn't open a file"));
    return () => {
      alive = false;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current); // forget the decrypted copy
    };
  }, [docId, f, onToast]);

  async function share() {
    if (!file) return;
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: f.name });
      } catch {
        /* closed the share sheet */
      }
    } else onToast("Sharing files isn't supported here — use Download");
  }

  function download() {
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = f.name;
    a.click();
  }

  return (
    <Box sx={{ borderRadius: 3, border: 1, borderColor: "divider", overflow: "hidden" }}>
      <Box
        onClick={() => url && window.open(url, "_blank", "noopener")}
        sx={{ height: 180, bgcolor: "surface.main", display: "grid", placeItems: "center", cursor: url ? "zoom-in" : "default" }}
      >
        {!url ? (
          <CircularProgress size={24} />
        ) : isImage ? (
          <Box component="img" src={url} alt={f.name} sx={{ maxWidth: "100%", maxHeight: 180, objectFit: "contain" }} />
        ) : (
          <Stack alignItems="center" spacing={0.5} sx={{ color: "text.secondary" }}>
            <PictureAsPdfOutlinedIcon sx={{ fontSize: 48 }} />
            <Typography variant="caption">Tap to open</Typography>
          </Stack>
        )}
      </Box>
      <Stack direction="row" alignItems="center" sx={{ px: 1, py: 0.5 }}>
        <Typography variant="caption" noWrap sx={{ flex: 1, minWidth: 0 }}>
          {f.name}
        </Typography>
        <Tooltip title="Share">
          <span>
            <IconButton size="small" disabled={!file} onClick={() => void share()} aria-label="share">
              <ShareOutlinedIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="Download">
          <span>
            <IconButton size="small" disabled={!url} onClick={download} aria-label="download">
              <DownloadOutlinedIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={confirm ? "Tap again to delete" : "Delete file"}>
          <IconButton size="small" color={confirm ? "error" : "default"} onClick={() => (confirm ? onDelete() : setConfirm(true))} aria-label="delete file">
            <DeleteOutlineIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>
    </Box>
  );
}

/** 🗂️ one vault document: number (hidden until you tap 👁), dates, notes, its files */
export default function VaultDocPage() {
  const { id } = useParams();
  const navigate = useSmoothNavigate();
  const [doc, setDoc] = useState<VaultDoc | null>(null);
  const [error, setError] = useState("");
  const [show, setShow] = useState(false);
  const { emojiOf } = useFolders();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [toast, setToast] = useState("");

  usePageHeader(
    {
      title: doc?.title ?? "Document",
      actions: doc ? (
        <IconButton onClick={() => setEditing(true)} aria-label="edit">
          <EditOutlinedIcon />
        </IconButton>
      ) : undefined,
    },
    [doc],
  );

  useEffect(() => {
    if (!id) return;
    getVaultDoc(id)
      .then(setDoc)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Couldn't open it"));
  }, [id]);

  if (error) return <Alert severity="error">{error}</Alert>;
  if (!doc) return <CircularProgress sx={{ display: "block", mx: "auto", mt: 6 }} />;
  const c = expiryChip(doc.expiresAt);
  // long numbers keep the last 4 (like a bank card); short ones are hidden completely
  const masked = !doc.number ? "" : doc.number.length > 6 ? doc.number.replace(/.(?=.{4})/g, "•") : "•".repeat(Math.max(doc.number.length, 4));

  return (
    <Box sx={{ maxWidth: 720, mx: "auto", pb: 6 }}>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Chip label={`${emojiOf(doc.folder)} ${doc.folder}`} />
        {c && <Chip color={c.color} variant={c.color === "default" ? "outlined" : "filled"} label={c.label} />}
        {doc.issuedAt && <Chip variant="outlined" label={`Issued ${new Date(doc.issuedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`} />}
      </Stack>

      {doc.number && (
        <Box sx={{ mt: 2, p: 1.5, borderRadius: 3, bgcolor: "surface.main" }}>
          <Typography variant="caption" color="text.secondary">
            Number
          </Typography>
          <Stack direction="row" alignItems="center">
            <Typography sx={{ flex: 1, fontFamily: "ui-monospace, Menlo, monospace", fontSize: 18, letterSpacing: 1 }}>{show ? doc.number : masked}</Typography>
            <IconButton onClick={() => setShow(!show)} aria-label={show ? "hide" : "show"}>
              {show ? <VisibilityOffOutlinedIcon /> : <VisibilityOutlinedIcon />}
            </IconButton>
            <IconButton
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(doc.number);
                  setToast("Number copied");
                } catch {
                  setToast("Couldn't copy");
                }
              }}
              aria-label="copy number"
            >
              <ContentCopyIcon />
            </IconButton>
          </Stack>
        </Box>
      )}
      {doc.notes && (
        <Typography sx={{ mt: 2, whiteSpace: "pre-wrap" }} color="text.secondary">
          {doc.notes}
        </Typography>
      )}

      <Typography variant="subtitle2" color="text.secondary" sx={{ mt: 3, mb: 1 }}>
        Files
      </Typography>
      {doc.files.length ? (
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 1.5 }}>
          {doc.files.map((f) => (
            <FileTile
              key={f._id}
              docId={doc._id}
              f={f}
              onToast={setToast}
              onDelete={async () => {
                try {
                  setDoc(await deleteVaultFile(doc._id, f._id));
                } catch {
                  setToast("Couldn't delete the file");
                }
              }}
            />
          ))}
        </Box>
      ) : (
        <Button onClick={() => setEditing(true)} sx={{ textTransform: "none" }}>
          + Add a photo or PDF
        </Button>
      )}

      <Box sx={{ mt: 4 }}>
        <Button
          color="error"
          startIcon={<DeleteOutlineIcon />}
          onClick={async () => {
            if (!confirmDelete) return setConfirmDelete(true);
            await deleteVaultDoc(doc._id);
            navigate("/dashboard/vault");
          }}
          sx={{ textTransform: "none" }}
        >
          {confirmDelete ? "Tap again to delete this document and its files" : "Delete document"}
        </Button>
      </Box>

      <VaultDocSheet open={editing} doc={doc} onClose={() => setEditing(false)} onSaved={setDoc} />
      <Snackbar open={!!toast} autoHideDuration={2500} onClose={() => setToast("")} message={toast} />
    </Box>
  );
}
