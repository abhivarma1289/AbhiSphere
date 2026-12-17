import { useEffect, useState } from "react";
import { Alert, Button, Stack, Switch, TextField, Typography } from "@mui/material";
import { getIdToken } from "../../lib/authToken";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

type Settings = { configured: boolean; phone: string; tasks: boolean; debts: boolean; vault: boolean; callsToday: number; maxPerDay: number };

async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const token = await getIdToken();
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = `Request failed (HTTP ${res.status})`;
    try {
      const b = await res.json();
      msg = Array.isArray(b.message) ? b.message.join(", ") : (b.message ?? msg);
    } catch {
      /* not JSON */
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

/** "98765 43210" / "+91 98765-43210" → "+919876543210" (India if no country code) */
const toE164 = (raw: string) => {
  const d = raw.replace(/[^\d+]/g, "");
  if (!d) return "";
  if (d.startsWith("+")) return d;
  if (d.length === 10) return `+91${d}`;
  if (d.length === 12 && d.startsWith("91")) return `+${d}`;
  return d;
};

/**
 * 📞 Phone-call reminders: at reminder time your MOBILE rings (a real call via Twilio), a voice reads the
 * reminder, and you say "done" or "snooze 30 minutes".
 */
export default function PhoneCallsCard() {
  const [s, setS] = useState<Settings | null>(null);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    call<Settings>("/calls/settings")
      .then((r) => {
        setS(r);
        setPhone(r.phone);
      })
      .catch(() => setNote({ ok: false, text: "Couldn't load phone-call settings." }));
  }, []);

  async function save(patch: Partial<Settings>) {
    setBusy(true);
    setNote(null);
    try {
      setS(await call<Settings>("/calls/settings", "PUT", patch));
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : "Couldn't save" });
    } finally {
      setBusy(false);
    }
  }

  if (!s) return note ? <Typography variant="body2">{note.text}</Typography> : null;

  const cleaned = toE164(phone);
  const changed = cleaned !== s.phone;
  const valid = !cleaned || /^\+[1-9]\d{7,14}$/.test(cleaned);

  return (
    <Stack spacing={1.5}>
      {!s.configured && (
        <Alert severity="info">Phone calls aren't switched on yet — the Twilio account still needs to be connected (one-time step).</Alert>
      )}
      <Typography variant="body2" color="text.secondary">
        Your mobile rings at reminder time and a voice reads the reminder. Say <b>"done"</b> or <b>"snooze 30 minutes"</b> — the app updates. Only 7 AM – 10 PM, max {s.maxPerDay} calls a day.
      </Typography>
      <Stack direction="row" spacing={1} alignItems="flex-start">
        <TextField
          size="small"
          fullWidth
          label="Your mobile number"
          placeholder="+91 98765 43210"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={!valid}
          helperText={!valid ? "Use the format +91 98765 43210" : " "}
          slotProps={{ htmlInput: { inputMode: "tel", autoComplete: "tel" } }}
        />
        {changed && (
          <Button variant="contained" disableElevation disabled={busy || !valid} onClick={() => void save({ phone: cleaned })} sx={{ textTransform: "none", borderRadius: 5, mt: 0.25 }}>
            Save
          </Button>
        )}
      </Stack>
      {(
        [
          ["tasks", "Tasks & reminders"],
          ["debts", "Lend & borrow due dates"],
          ["vault", "Documents expiring"],
        ] as const
      ).map(([k, label]) => (
        <Stack key={k} direction="row" alignItems="center" justifyContent="space-between">
          <Typography>📞 {label}</Typography>
          <Switch checked={s[k]} disabled={busy || !s.phone} onChange={(e) => void save({ [k]: e.target.checked })} />
        </Stack>
      ))}
      <Button
        disabled={busy || !s.phone || !s.configured}
        onClick={async () => {
          setBusy(true);
          setNote(null);
          try {
            const r = await call<{ called: boolean; reason?: string }>("/calls/test", "POST");
            setNote(r.called ? { ok: true, text: "Calling your phone now…" } : { ok: false, text: r.reason ?? "Couldn't call." });
          } catch (e) {
            setNote({ ok: false, text: e instanceof Error ? e.message : "Couldn't call." });
          } finally {
            setBusy(false);
          }
        }}
        sx={{ alignSelf: "flex-start", textTransform: "none" }}
      >
        📞 Call me now (test)
      </Button>
      {s.configured && s.callsToday > 0 && (
        <Typography variant="caption" color="text.secondary">
          {s.callsToday} of {s.maxPerDay} calls used today
        </Typography>
      )}
      {note && <Alert severity={note.ok ? "success" : "warning"}>{note.text}</Alert>}
    </Stack>
  );
}
