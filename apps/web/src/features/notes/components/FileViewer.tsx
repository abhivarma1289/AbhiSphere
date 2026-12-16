import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  CircularProgress,
  Dialog,
  IconButton,
  Toolbar,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CloseIcon from "@mui/icons-material/Close";
import DownloadOutlinedIcon from "@mui/icons-material/DownloadOutlined";
import ZoomInIcon from "@mui/icons-material/ZoomIn";
import ZoomOutIcon from "@mui/icons-material/ZoomOut";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { fetchOriginalFile } from "../api";
import { kindOf, saveBlob } from "../fileUtils";
import { useBackButton } from "../../../lib/useBackButton";

/** Zoom steps (1 = fit the screen width). */
const ZOOMS = [1, 1.5, 2, 3];

type Props = {
  open: boolean;
  noteId: string;
  fileName: string;
  onClose: () => void;
};

/**
 * In-app viewer for the ORIGINAL file — like a phone's Photos app:
 * dark background, fills the screen width, zoom with − / + or double-tap, drag to pan.
 * PDFs are drawn page by page with pdf.js (works on every phone, even Android Chrome)
 * and re-drawn at each zoom level so text stays sharp.
 */
export default function FileViewer({ open, noteId, fileName, onClose }: Props) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const kind = kindOf(fileName);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [text, setText] = useState("");
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [zoomIndex, setZoomIndex] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<HTMLDivElement>(null);
  const zoom = ZOOMS[zoomIndex];
  const zoomable = kind === "image" || kind === "pdf";

  // 1) fetch the file when the viewer opens (and reset zoom)
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setBlob(null);
    setPdf(null);
    setError("");
    setText("");
    setZoomIndex(0);
    setLoading(true);
    fetchOriginalFile(noteId)
      .then(async (b) => {
        if (cancelled) return;
        setBlob(b);
        if (kind === "text") setText(await b.text());
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Could not open the file"))
      .finally(() => !cancelled && kind !== "pdf" && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, noteId, kind]);

  // 2) image → object URL (freed when closed)
  useEffect(() => {
    if (!blob || kind !== "image") return;
    const url = URL.createObjectURL(blob);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [blob, kind]);

  // 3) PDF → open the document once (pdf.js is loaded only when a PDF is opened)
  useEffect(() => {
    if (!blob || kind !== "pdf") return;
    let cancelled = false;
    let doc: PDFDocumentProxy | undefined;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
        if (cancelled) void doc.destroy();
        else setPdf(doc);
      } catch {
        if (!cancelled) {
          setError("Could not show this PDF here — use Download instead.");
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      void doc?.destroy();
    };
  }, [blob, kind]);

  // 4) PDF → draw every page at the current zoom (re-drawn on zoom = always sharp)
  useEffect(() => {
    const container = pagesRef.current;
    const scroller = scrollRef.current;
    if (!pdf || !container || !scroller) return;
    let cancelled = false;

    (async () => {
      const fitWidth = Math.min(scroller.clientWidth - 16, 900); // page width at 100%
      const cssWidth = fitWidth * zoom;
      const dpr = Math.min(window.devicePixelRatio || 1, 2); // cap = less phone memory
      const canvases: HTMLCanvasElement[] = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        if (cancelled) return;
        const page = await pdf.getPage(n);
        const scale = cssWidth / page.getViewport({ scale: 1 }).width;
        const viewport = page.getViewport({ scale: scale * dpr });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        Object.assign(canvas.style, {
          width: `${cssWidth}px`,
          display: "block",
          margin: "0 auto 12px",
          background: "#fff",
        });
        await page.render({ canvas, viewport }).promise;
        canvases.push(canvas);
        if (n === 1 && !cancelled) {
          container.replaceChildren(canvas); // swap only when the new page 1 is ready (no flicker)
          setLoading(false);
        } else if (!cancelled) {
          container.appendChild(canvas);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdf, zoom]);

  function changeZoom(next: number) {
    const scroller = scrollRef.current;
    const clamped = Math.max(0, Math.min(ZOOMS.length - 1, next));
    if (!scroller || clamped === zoomIndex) return;
    // keep the same spot in the middle of the screen while zooming
    const ratio = ZOOMS[clamped] / zoom;
    const cx = scroller.scrollLeft + scroller.clientWidth / 2;
    const cy = scroller.scrollTop + scroller.clientHeight / 2;
    setZoomIndex(clamped);
    requestAnimationFrame(() => {
      scroller.scrollLeft = cx * ratio - scroller.clientWidth / 2;
      scroller.scrollTop = cy * ratio - scroller.clientHeight / 2;
    });
  }

  /** Double-tap / double-click: fit ↔ 2× */
  function toggleZoom() {
    changeZoom(zoomIndex === 0 ? 2 : 0);
  }

  const download = () => blob && saveBlob(blob, fileName);
  useBackButton(open, onClose); // 📱 phone Back → back to the note

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={fullScreen}
      fullWidth
      maxWidth="lg"
      slotProps={{
        paper: {
          sx: {
            bgcolor: "#111",
            color: "#fff",
            height: { sm: "90vh" },
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          },
        },
      }}
    >
      {/* top bar: ✕ · name · − 100% + · ⬇ */}
      <Toolbar
        variant="dense"
        disableGutters
        sx={{ px: 0.5, gap: 0.5, bgcolor: "rgba(0,0,0,.6)", borderBottom: "1px solid rgba(255,255,255,.12)" }}
      >
        <IconButton aria-label={fullScreen ? "back" : "close"} onClick={onClose} sx={{ color: "inherit" }}>
          {fullScreen ? <ArrowBackIcon /> : <CloseIcon />}
        </IconButton>
        <Typography variant="subtitle2" noWrap sx={{ flex: 1, minWidth: 0 }}>
          {fileName}
        </Typography>
        {zoomable && (
          <>
            <IconButton
              aria-label="zoom out"
              onClick={() => changeZoom(zoomIndex - 1)}
              disabled={zoomIndex === 0}
              sx={{ color: "inherit", "&.Mui-disabled": { color: "rgba(255,255,255,.3)" } }}
            >
              <ZoomOutIcon />
            </IconButton>
            <Typography variant="caption" sx={{ width: 36, textAlign: "center" }}>
              {Math.round(zoom * 100)}%
            </Typography>
            <IconButton
              aria-label="zoom in"
              onClick={() => changeZoom(zoomIndex + 1)}
              disabled={zoomIndex === ZOOMS.length - 1}
              sx={{ color: "inherit", "&.Mui-disabled": { color: "rgba(255,255,255,.3)" } }}
            >
              <ZoomInIcon />
            </IconButton>
          </>
        )}
        <IconButton aria-label="download" onClick={download} disabled={!blob} sx={{ color: "inherit" }}>
          <DownloadOutlinedIcon />
        </IconButton>
      </Toolbar>

      {/* the file — scrolls both ways when zoomed in */}
      <Box
        ref={scrollRef}
        onDoubleClick={zoomable ? toggleZoom : undefined}
        sx={{ flex: 1, overflow: "auto", WebkitOverflowScrolling: "touch", position: "relative" }}
      >
        {loading && (
          <Box sx={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <CircularProgress sx={{ color: "#fff" }} />
          </Box>
        )}
        {error && (
          <Alert severity="error" sx={{ m: 2 }}>
            {error}
          </Alert>
        )}

        {kind === "image" && imageUrl && (
          // at 100% the image fills the width (and is centred if it's short);
          // zoomed in, it gets wider than the screen and you drag to move around
          <Box sx={{ minHeight: "100%", display: "flex", alignItems: "center", width: `${zoom * 100}%` }}>
            <Box
              component="img"
              src={imageUrl}
              alt={fileName}
              draggable={false}
              sx={{ display: "block", width: "100%", height: "auto", bgcolor: "#fff" }}
            />
          </Box>
        )}

        {kind === "pdf" && <Box ref={pagesRef} sx={{ py: 1, width: "max-content", minWidth: "100%" }} />}

        {kind === "text" && text && (
          <Box
            component="pre"
            sx={{
              m: { xs: 1, sm: 2 },
              p: 2,
              bgcolor: "#fff",
              color: "#000",
              borderRadius: 1,
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              fontSize: 15,
              lineHeight: 1.5,
            }}
          >
            {text}
          </Box>
        )}
      </Box>

      {zoomable && !loading && !error && (
        <Typography
          variant="caption"
          sx={{ textAlign: "center", py: 0.5, color: "rgba(255,255,255,.5)", display: { xs: "block", sm: "none" } }}
        >
          Double-tap to zoom · drag to move
        </Typography>
      )}
    </Dialog>
  );
}
