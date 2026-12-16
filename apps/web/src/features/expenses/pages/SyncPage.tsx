import { useEffect, useState } from "react";
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Snackbar, Stack, Typography } from "@mui/material";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import MailOutlineIcon from "@mui/icons-material/MailOutline";
import SmsOutlinedIcon from "@mui/icons-material/SmsOutlined";
import { usePageHeader } from "../../../layouts/header";
import { API_URL, createSyncKey, gmailScript, revokeSyncKey, syncStatus, type SyncStatus } from "../syncApi";

const box = { p: 2, borderRadius: 4, border: 1, borderColor: "divider" } as const;
const code = {
  p: 1.5,
  borderRadius: 2,
  bgcolor: "surface.main",
  fontFamily: "ui-monospace, Menlo, monospace",
  fontSize: 12,
  whiteSpace: "pre-wrap",
  wordBreak: "break-all",
  maxHeight: 220,
  overflow: "auto",
} as const;

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <Stack direction="row" spacing={1.25} sx={{ mt: 1.25 }}>
      <Box sx={{ width: 22, height: 22, borderRadius: "50%", bgcolor: "primary.main", color: "primary.contrastText", fontSize: 12, fontWeight: 700, display: "grid", placeItems: "center", flexShrink: 0 }}>
        {n}
      </Box>
      <Typography variant="body2" component="div" sx={{ flex: 1 }}>
        {children}
      </Typography>
    </Stack>
  );
}

/**
 * 🔄 Auto-sync: bank alerts → expenses, automatically, with the exact time.
 *   📧 Gmail — a tiny script in YOUR Gmail (no Google verification, only bank emails)
 *   📱 SMS (Android) — MacroDroid forwards bank SMS
 * Alerts are read with patterns, never by an AI. The alert text isn't stored.
 */
export default function SyncPage() {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [key, setKey] = useState(""); // shown only right after making it
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [confirm, setConfirm] = useState<"new" | "off" | null>(null);

  usePageHeader({ title: "Auto-sync" }, []);
  useEffect(() => {
    syncStatus()
      .then(setStatus)
      .catch(() => setStatus({ connected: false, lastSyncAt: null, lastSyncAdded: 0 }));
  }, []);

  async function makeKey() {
    setConfirm(null);
    setBusy(true);
    try {
      const r = await createSyncKey();
      setKey(r.key);
      setStatus((s) => ({ lastSyncAt: null, lastSyncAdded: 0, ...s, connected: true }));
    } catch {
      setToast("Couldn't make a key — try again");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setConfirm(null);
    await revokeSyncKey().catch(() => {});
    setKey("");
    setStatus((s) => (s ? { ...s, connected: false } : s));
    setToast("Sync is off — the key no longer works");
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setToast(`${what} copied`);
    } catch {
      setToast("Couldn't copy — long-press to select it");
    }
  }

  const k = key || "PASTE_YOUR_KEY_HERE";

  return (
    <Box sx={{ maxWidth: 720, mx: "auto", pb: 6 }}>
      {/* status + key */}
      <Box sx={box}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography sx={{ fontWeight: 600 }}>Your sync key</Typography>
          {status && <Chip size="small" color={status.connected ? "success" : "default"} label={status.connected ? "On" : "Off"} />}
        </Stack>
        {status?.lastSyncAt && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Last sync {new Date(status.lastSyncAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · {status.lastSyncAdded} new
          </Typography>
        )}
        {key ? (
          <>
            <Alert severity="warning" sx={{ mt: 1.5 }}>
              Copy it now — it's shown only once. It only lets someone ADD expenses to your account, nothing else.
            </Alert>
            <Box sx={{ ...code, mt: 1 }}>{key}</Box>
            <Button size="small" startIcon={<ContentCopyIcon />} onClick={() => void copy(key, "Key")} sx={{ mt: 1, textTransform: "none" }}>
              Copy key
            </Button>
          </>
        ) : (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {status?.connected
              ? "A key is active. For security it isn't shown again — make a new one if you need it (the old one stops working)."
              : "Make a key, then set up Gmail and/or SMS below."}
          </Typography>
        )}
        <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
          <Button variant="contained" disableElevation disabled={busy} onClick={() => (status?.connected ? setConfirm("new") : void makeKey())} sx={{ textTransform: "none", borderRadius: 5 }}>
            {status?.connected ? "Make a new key" : "Make my sync key"}
          </Button>
          {status?.connected && (
            <Button color="error" onClick={() => setConfirm("off")} sx={{ textTransform: "none" }}>
              Turn off
            </Button>
          )}
        </Stack>
      </Box>

      {/* 📧 Gmail */}
      <Box sx={{ ...box, mt: 2 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <MailOutlineIcon color="primary" />
          <Typography sx={{ fontWeight: 600 }}>Gmail bank alerts</Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          A small script runs inside your own Gmail every 15 minutes and sends only emails from your banks. Easiest on a laptop.
        </Typography>
        <Step n={1}>
          Open{" "}
          <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">
            script.google.com → New project
          </a>{" "}
          (signed in to the Gmail that gets your bank alerts).
        </Step>
        <Step n={2}>Delete what's there and paste this {key ? "(your key is already in it)" : "— make a key first so it's filled in"}:</Step>
        <Box sx={{ ...code, mt: 1 }}>{gmailScript(k)}</Box>
        <Button size="small" startIcon={<ContentCopyIcon />} onClick={() => void copy(gmailScript(k), "Script")} sx={{ mt: 1, textTransform: "none" }}>
          Copy script
        </Button>
        <Step n={3}>
          Save (💾), pick <b>setup</b> in the function list at the top, press <b>▶ Run</b>.
        </Step>
        <Step n={4}>
          Google asks for permission. Because it's <b>your own</b> script it says "Google hasn't verified this app" → <b>Advanced</b> → <b>Go to … (unsafe)</b> → <b>Allow</b>.
        </Step>
        <Step n={5}>Done — the last 30 days of bank alerts come in now, then every 15 minutes.</Step>
      </Box>

      {/* 📱 SMS */}
      <Box sx={{ ...box, mt: 2 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <SmsOutlinedIcon color="primary" />
          <Typography sx={{ fontWeight: 600 }}>SMS bank alerts (Android)</Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Instant — every bank SMS is added within seconds. Uses the free MacroDroid app.
        </Typography>
        <Step n={1}>Install <b>MacroDroid</b> from the Play Store → <b>Add Macro</b>.</Step>
        <Step n={2}>
          <b>Trigger</b>: SMS Received → <i>Any number</i> → Message content <b>contains</b> <code>debited</code> (add a second trigger for <code>credited</code>,
          and one for <code>spent</code>).
        </Step>
        <Step n={3}>
          <b>Action</b>: Connectivity → <b>HTTP Request</b>:
          <Box sx={{ ...code, mt: 1 }}>{`Method:  POST\nURL:     ${API_URL}/sync/sms\nHeader:  X-Sync-Key = ${k}\nBody:    Form (application/x-www-form-urlencoded)\n         from = [sms_number]\n         body = [sms_message]`}</Box>
          <Button size="small" startIcon={<ContentCopyIcon />} onClick={() => void copy(`${API_URL}/sync/sms`, "Address")} sx={{ mt: 1, textTransform: "none" }}>
            Copy address
          </Button>
        </Step>
        <Step n={4}>Name it "AuraOrbit", save, and allow SMS permission when asked.</Step>
      </Box>

      <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 2, px: 0.5 }}>
        🔒 Alerts are read with simple rules on our server — never by an AI — and the message text isn't stored, only the expense it creates. OTPs, offers and bill
        reminders are skipped. The same alert never adds twice, and if you already typed the same amount within 15 minutes it's treated as the same spend.
      </Typography>

      <Dialog open={!!confirm} onClose={() => setConfirm(null)}>
        <DialogTitle>{confirm === "new" ? "Make a new key?" : "Turn off auto-sync?"}</DialogTitle>
        <DialogContent>
          {confirm === "new"
            ? "The old key stops working — you'll need to paste the new one into your Gmail script / MacroDroid."
            : "Your Gmail script / MacroDroid will stop adding expenses. Entries already added stay."}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(null)}>Cancel</Button>
          <Button color={confirm === "off" ? "error" : "primary"} variant="contained" onClick={() => void (confirm === "new" ? makeKey() : turnOff())}>
            {confirm === "new" ? "Make new key" : "Turn off"}
          </Button>
        </DialogActions>
      </Dialog>
      <Snackbar open={!!toast} autoHideDuration={2500} onClose={() => setToast("")} message={toast} />
    </Box>
  );
}
