import { useEffect, useState } from "react";
import { Alert, Button, Stack, Switch, Typography } from "@mui/material";
import { disablePush, enablePush, getCallStyle, pushState, sendTestCall, sendTestPush, setCallStyle } from "./push";

/**
 * 🔔 On / off for THIS device + a test button. Reminders for tasks (at due, before, repeat until done…)
 * and loans (return dates) arrive as phone notifications with ✓ Done / Snooze buttons.
 */
export default function NotificationsCard({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<"unsupported" | "blocked" | "on" | "off" | "loading">("loading");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [callStyle, setCallStyleState] = useState(false);
  useEffect(() => {
    if (state === "on" && !compact) void getCallStyle().then(setCallStyleState).catch(() => {});
  }, [state, compact]);

  useEffect(() => {
    pushState()
      .then(setState)
      .catch(() => setState("off"));
  }, []);

  async function toggle(on: boolean) {
    setBusy(true);
    setNote("");
    try {
      if (on) setState(await enablePush());
      else {
        await disablePush();
        setState("off");
      }
    } catch {
      setNote("Couldn't change it — try again.");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    try {
      const { sent } = await sendTestPush();
      setNote(sent ? "Sent — it should pop up in a few seconds." : "Nothing was sent — turn notifications off and on again.");
    } catch {
      setNote("Couldn't send the test.");
    } finally {
      setBusy(false);
    }
  }

  if (state === "unsupported")
    return compact ? null : (
      <Typography variant="body2" color="text.secondary">
        This browser can't show notifications. On Android use Chrome; on iPhone, add the app to your Home Screen first.
      </Typography>
    );

  if (compact && state === "on") return null;

  return (
    <Stack spacing={1}>
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Typography sx={{ fontWeight: compact ? 600 : 400 }}>{compact ? "🔔 Get these on your phone?" : "Reminders on this phone"}</Typography>
        <Switch checked={state === "on"} disabled={busy || state === "loading" || state === "blocked"} onChange={(e) => void toggle(e.target.checked)} />
      </Stack>
      {state === "blocked" && (
        <Alert severity="warning">Notifications are blocked for this site. Open Chrome's site settings (🔒 next to the address) → Notifications → Allow.</Alert>
      )}
      {state === "on" && !compact && (
        <Button size="small" onClick={() => void test()} disabled={busy} sx={{ alignSelf: "flex-start", textTransform: "none" }}>
          Send a test notification
        </Button>
      )}
      {state === "on" && !compact && (
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Stack>
            <Typography>📞 Reminders as a call</Typography>
            <Typography variant="caption" color="text.secondary">
              Rings like a call — tap Answer and the AI tells you the reminder; say "done" or "snooze 30 minutes".
            </Typography>
          </Stack>
          <Switch
            checked={callStyle}
            disabled={busy}
            onChange={async (e) => {
              const on = e.target.checked;
              setCallStyleState(on);
              try {
                await setCallStyle(on);
              } catch {
                setCallStyleState(!on);
                setNote("Couldn't change it — try again.");
              }
            }}
          />
        </Stack>
      )}
      {state === "on" && !compact && callStyle && (
        <Button
          size="small"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await sendTestCall();
              setNote(r.reason ?? (r.sent ? "Calling… lock the phone or switch apps — it rings in a few seconds." : "Nothing was sent — turn notifications off and on again."));
            } catch {
              setNote("Couldn't send the test call.");
            } finally {
              setBusy(false);
            }
          }}
          sx={{ alignSelf: "flex-start", textTransform: "none" }}
        >
          📞 Try a reminder call
        </Button>
      )}
      {!compact && (
        <Typography variant="caption" color="text.secondary">
          Task reminders and money-return dates arrive here, with ✓ Done and Snooze buttons. Repeats wait quietly from 10 PM to 7 AM.
        </Typography>
      )}
      {note && <Typography variant="caption">{note}</Typography>}
    </Stack>
  );
}
