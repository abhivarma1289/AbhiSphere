import { useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Menu,
  MenuItem,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import UploadFileOutlinedIcon from "@mui/icons-material/UploadFileOutlined";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import { usePageHeader } from "../../../layouts/header";
import { useSmoothNavigate } from "../../../lib/useSmoothNavigate";
import { CodedError, importTransactions, parseStatement } from "../api";
import { TRANSFER, money, type ParsedTransaction } from "../types";
import { useExpenseSettings } from "../useExpenseSettings";

type Row = ParsedTransaction & { id: number; on: boolean };

const merchantOf = (r: Row) => r.merchant.toLowerCase().replace(/[^a-z0-9]/g, "");

/** "2026-12-03" + "18:45" → "Wed 3 Dec · 6:45 PM" */
function when(r: ParsedTransaction): string {
  const [y, m, d] = r.date.split("-").map(Number);
  const [hh, mm] = (r.time ?? "00:00").split(":").map(Number);
  const dt = new Date(y, m - 1, d, hh, mm);
  const day = dt.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  return r.time ? `${day} · ${dt.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : day;
}

/**
 * 🧾 Import a bank / card statement:
 *   1. pick the file (PDF — password-protected is fine — CSV, or a photo)
 *   2. the AI reads every transaction and picks a category
 *   3. YOU review: untick what you don't want, fix categories (fixing one fixes that merchant everywhere)
 *   4. Import → saved; the app remembers your categories for next time.
 * Rows you already have are unticked automatically. The statement file itself is never stored.
 */
export default function ImportStatementPage() {
  const navigate = useSmoothNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [needsPassword, setNeedsPassword] = useState(false);
  const [stage, setStage] = useState<"pick" | "reading" | "review" | "saving">("pick");
  const [rows, setRows] = useState<Row[]>([]);
  const [ocr, setOcr] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [menu, setMenu] = useState<{ el: HTMLElement; row: Row } | null>(null);
  const { settings, save: saveSettings, categoriesFor, emojiFor } = useExpenseSettings();
  const [account, setAccount] = useState(""); // which bank / card this statement is from
  const [newAccount, setNewAccount] = useState("");

  usePageHeader({ title: "Import statement" }, []);

  async function read(f: File, pw?: string) {
    setStage("reading");
    setError("");
    try {
      const r = await parseStatement(f, pw);
      setRows(r.transactions.map((t, i) => ({ ...t, id: i, on: !t.duplicate })));
      setOcr(r.ocr);
      if (r.truncated) setToast("Very long statement — only the first 600 rows were read.");
      setStage("review");
      setNeedsPassword(false);
      setPassword(""); // used once, never kept
    } catch (e) {
      setStage("pick");
      if (e instanceof CodedError && (e.code === "PASSWORD_REQUIRED" || e.code === "WRONG_PASSWORD")) {
        setNeedsPassword(true);
        setError(e.code === "WRONG_PASSWORD" ? e.message : "");
      } else setError(e instanceof Error ? e.message : "Couldn't read the statement");
    }
  }

  function pick(f: File | undefined) {
    if (!f) return;
    setFile(f);
    setNeedsPassword(false);
    setPassword("");
    void read(f);
  }

  /** fix one row's category → every row from the same merchant (and same in/out) gets it too */
  function setCategory(row: Row, category: string) {
    const key = merchantOf(row);
    const same = (r: Row) => r.id === row.id || (!!key && merchantOf(r) === key && r.type === row.type);
    const n = rows.filter(same).length;
    setRows((rs) => rs.map((r) => (same(r) ? { ...r, category, learned: false } : r)));
    setMenu(null);
    if (n > 1) setToast(`Changed all ${n} from ${row.merchant}`);
  }

  const chosen = rows.filter((r) => r.on);
  const totals = useMemo(() => {
    let spent = 0;
    let received = 0;
    for (const r of chosen) {
      if (r.category === TRANSFER) continue;
      if (r.type === "debit") spent += r.amount;
      else received += r.amount;
    }
    return { spent, received };
  }, [chosen]);
  const dupes = rows.filter((r) => r.duplicate).length;

  async function save() {
    setStage("saving");
    setError("");
    try {
      const { imported } = await importTransactions(
        chosen.map(({ date, time, amount, type, merchant, note, category }) => ({ date, time, amount, type, merchant, note, category })),
        account,
      );
      const last = chosen.reduce((m, r) => (r.date > m ? r.date : m), chosen[0].date); // open the statement's month
      navigate(`/dashboard/expenses?month=${last.slice(0, 7)}&imported=${imported}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
      setStage("review");
    }
  }

  // ───────── 1. pick a file ─────────
  if (stage === "pick" || stage === "reading")
    return (
      <Box sx={{ maxWidth: 560, mx: "auto" }}>
        <input
          ref={fileRef}
          type="file"
          hidden
          accept=".pdf,.csv,.txt,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,text/csv,image/*"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = ""; // the same file can be picked again
          }}
        />
        <Box
          onClick={() => stage === "pick" && fileRef.current?.click()}
          sx={{
            p: 4,
            borderRadius: 5,
            border: 2,
            borderStyle: "dashed",
            borderColor: "divider",
            textAlign: "center",
            cursor: stage === "pick" ? "pointer" : "default",
          }}
        >
          {stage === "reading" ? (
            <>
              <CircularProgress />
              <Typography sx={{ mt: 2, fontWeight: 600 }}>Reading your statement…</Typography>
              <Typography variant="body2" color="text.secondary">
                Usually 10–30 seconds
              </Typography>
            </>
          ) : (
            <>
              <UploadFileOutlinedIcon sx={{ fontSize: 48, color: "primary.main" }} />
              <Typography sx={{ mt: 1, fontWeight: 600 }}>{file ? file.name : "Choose a bank or card statement"}</Typography>
              <Typography variant="body2" color="text.secondary">
                PDF (password-protected is fine) · CSV · photo
              </Typography>
            </>
          )}
        </Box>

        {needsPassword && file && stage === "pick" && (
          <Stack spacing={1.5} sx={{ mt: 2.5 }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <LockOutlinedIcon fontSize="small" color="action" />
              <Typography variant="body2">This PDF has a password. Banks often use part of your name + birth date.</Typography>
            </Stack>
            <TextField
              type="password"
              label="PDF password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && password && void read(file, password)}
              autoFocus
              autoComplete="off"
              size="small"
            />
            <Button variant="contained" disableElevation disabled={!password} onClick={() => void read(file, password)} sx={{ borderRadius: 5, textTransform: "none" }}>
              Open statement
            </Button>
          </Stack>
        )}

        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}

        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 2.5 }}>
          🔒 Account, card and phone numbers are hidden before the AI reads the text, and the file is never stored. The password is used
          once and not kept. You review everything before anything is saved.
        </Typography>
      </Box>
    );

  // ───────── 2. review ─────────
  return (
    <Box sx={{ maxWidth: 720, mx: "auto", pb: 14 }}>
      <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mb: 1.5 }}>
        <Chip label={`${rows.length} found`} />
        {dupes > 0 && <Chip variant="outlined" label={`${dupes} already added`} />}
        <Chip variant="outlined" color="error" label={`Spent ${money(totals.spent)}`} />
        <Chip variant="outlined" color="success" label={`Received ${money(totals.received)}`} />
      </Stack>
      {/* 🏦 which bank / card is this statement from? */}
      <Box sx={{ mb: 1.5, p: 1.5, borderRadius: 4, border: 1, borderColor: "divider" }}>
        <Typography variant="subtitle2" sx={{ mb: 1 }}>
          Which bank or card is this?
        </Typography>
        <Stack direction="row" flexWrap="wrap" gap={1}>
          {settings.accounts.map((a) => (
            <Chip
              key={a}
              label={`🏦 ${a}`}
              color={account === a ? "primary" : "default"}
              variant={account === a ? "filled" : "outlined"}
              onClick={() => setAccount(account === a ? "" : a)}
            />
          ))}
        </Stack>
        <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
          <TextField
            size="small"
            fullWidth
            placeholder="Add: e.g. HDFC Savings"
            value={newAccount}
            onChange={(e) => setNewAccount(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 40 } }}
          />
          <Button
            disabled={!newAccount.trim()}
            onClick={() => {
              const a = newAccount.trim();
              void saveSettings({ accounts: [...settings.accounts.filter((x) => x !== a), a] });
              setAccount(a);
              setNewAccount("");
            }}
            sx={{ textTransform: "none" }}
          >
            Add
          </Button>
        </Stack>
      </Box>
      {ocr && (
        <Alert severity="info" sx={{ mb: 1.5 }}>
          Read from a picture — check the amounts.
        </Alert>
      )}
      {!rows.length && <Alert severity="warning">No transactions found in this file.</Alert>}

      {!!rows.length && (
        <Stack direction="row" alignItems="center" sx={{ mb: 0.5 }}>
          <Checkbox
            checked={chosen.length === rows.length}
            indeterminate={chosen.length > 0 && chosen.length < rows.length}
            onChange={(e) => setRows((rs) => rs.map((r) => ({ ...r, on: e.target.checked })))}
          />
          <Typography variant="body2" color="text.secondary">
            {chosen.length} selected · tap a category to change it
          </Typography>
        </Stack>
      )}

      <Box sx={{ borderRadius: 4, border: rows.length ? 1 : 0, borderColor: "divider", overflow: "hidden" }}>
        {rows.map((r, i) => (
          <Stack
            key={r.id}
            direction="row"
            alignItems="center"
            spacing={1}
            sx={{ pl: 0.5, pr: 1.5, py: 1, borderTop: i ? 1 : 0, borderColor: "divider", opacity: r.on ? 1 : 0.5 }}
          >
            <Checkbox checked={r.on} onChange={(e) => setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, on: e.target.checked } : x)))} />
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography noWrap sx={{ fontWeight: 500 }}>
                {r.merchant || r.note || "—"}
              </Typography>
              <Typography variant="caption" color="text.secondary" component="div" noWrap>
                {when(r)}
                {r.note && r.merchant ? ` · ${r.note}` : ""}
                {r.duplicate ? " · already added" : ""}
              </Typography>
              <Chip
                size="small"
                label={`${emojiFor(r.category)} ${r.category}${r.learned ? " · learned" : ""}`}
                onClick={(e) => setMenu({ el: e.currentTarget, row: r })}
                sx={{ mt: 0.5 }}
              />
            </Box>
            <Typography sx={{ fontWeight: 600, whiteSpace: "nowrap", color: r.type === "credit" ? "success.main" : "text.primary" }}>
              {r.type === "debit" ? "−" : "+"}
              {money(r.amount)}
            </Typography>
          </Stack>
        ))}
      </Box>
      {rows.some((r) => r.category === TRANSFER) && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
          🔁 Transfers (between your own accounts, card bill payments) are saved but not counted as spending or income.
        </Typography>
      )}

      {error && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error}
        </Alert>
      )}

      <Menu anchorEl={menu?.el} open={!!menu} onClose={() => setMenu(null)} slotProps={{ paper: { sx: { maxHeight: 360 } } }}>
        {categoriesFor(menu?.row.type ?? "debit").map((c) => (
          <MenuItem key={c} selected={menu?.row.category === c} onClick={() => menu && setCategory(menu.row, c)}>
            {emojiFor(c)} {c}
          </MenuItem>
        ))}
      </Menu>

      {/* sticky action bar — thumb reach, above the phone's bottom nav */}
      <Box
        sx={{
          position: "fixed",
          left: 0,
          right: 0,
          bottom: { xs: "max(var(--bottom-nav, 0px), env(safe-area-inset-bottom))", md: 0 },
          p: 1.5,
          bgcolor: "background.paper",
          borderTop: 1,
          borderColor: "divider",
          zIndex: 10,
        }}
      >
        <Stack direction="row" spacing={1} sx={{ maxWidth: 720, mx: "auto" }}>
          <Button onClick={() => setStage("pick")} disabled={stage === "saving"} sx={{ textTransform: "none" }}>
            Other file
          </Button>
          <Button
            fullWidth
            variant="contained"
            disableElevation
            disabled={!chosen.length || stage === "saving"}
            onClick={() => void save()}
            startIcon={stage === "saving" ? <CircularProgress size={16} color="inherit" /> : undefined}
            sx={{ borderRadius: 5, textTransform: "none" }}
          >
            Import {chosen.length}
          </Button>
        </Stack>
      </Box>

      <Snackbar open={!!toast} autoHideDuration={2500} onClose={() => setToast("")} message={toast} />
    </Box>
  );
}
