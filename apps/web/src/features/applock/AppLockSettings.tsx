import { useEffect, useState } from "react";
import { getAuth } from "firebase/auth";
import { Alert, Box, Button, Chip, Dialog, DialogContent, DialogTitle, Stack, Switch, Typography } from "@mui/material";
import FingerprintIcon from "@mui/icons-material/Fingerprint";
import PinPad from "./PinPad";
import { biometricAvailable, checkPin, getLock, LOCK_EVENT, makePinConfig, markSeen, registerBiometric, saveLock, verifyBiometric } from "./lock";

const AFTER = [
  [0, "Immediately"],
  [60_000, "1 min"],
  [5 * 60_000, "5 min"],
  [15 * 60_000, "15 min"],
] as const;

/** 🔒 Profile → App Lock: on/off, PIN, fingerprint, lock after… */
export default function AppLockSettings() {
  const user = getAuth().currentUser;
  const uid = user?.uid ?? "";
  const [cfg, setCfg] = useState(() => (uid ? getLock(uid) : null));
  const [bio, setBio] = useState(false);
  // dialogs: set a PIN (twice) · prove it's you before turning off / changing
  const [step, setStep] = useState<null | "new" | "confirm" | "verify-off" | "verify-change" | "bio">(null);
  const [len, setLen] = useState<4 | 6>(4);
  const [pin, setPin] = useState("");
  const [first, setFirst] = useState("");
  const [msg, setMsg] = useState("");
  const [shake, setShake] = useState(false);

  useEffect(() => {
    void biometricAvailable().then(setBio);
    const reload = () => setCfg(getLock(uid));
    window.addEventListener(LOCK_EVENT, reload);
    return () => window.removeEventListener(LOCK_EVENT, reload);
  }, [uid]);

  const wrong = (text: string) => {
    setMsg(text);
    setShake(true);
    window.setTimeout(() => {
      setShake(false);
      setPin("");
    }, 420);
  };

  // the pad filled up → next step
  useEffect(() => {
    const need = step === "verify-off" || step === "verify-change" ? (cfg?.pinLength ?? 4) : len;
    if (!step || pin.length < need) return;
    void (async () => {
      if (step === "new") {
        setFirst(pin);
        setPin("");
        setMsg("");
        setStep("confirm");
      } else if (step === "confirm") {
        if (pin !== first) return wrong("They don't match — try again");
        const made = await makePinConfig(pin, cfg?.afterMs ?? 60_000, cfg?.credentialId);
        saveLock(uid, made);
        setCfg(made);
        markSeen(uid); // you just unlocked it yourself
        setStep(bio && !made.credentialId ? "bio" : null); // 👆 offer fingerprint / face right away
        setPin("");
        setMsg("");
      } else if (cfg && (await checkPin(cfg, pin))) {
        setPin("");
        setMsg("");
        if (step === "verify-off") {
          saveLock(uid, null);
          setStep(null);
        } else setStep("new");
      } else wrong("Wrong PIN");
    })();
  }, [pin]); // eslint-disable-line react-hooks/exhaustive-deps

  async function proveThen(next: "verify-off" | "verify-change") {
    // fingerprint first (quicker); else the PIN
    if (cfg?.credentialId && (await verifyBiometric(cfg.credentialId))) {
      if (next === "verify-off") saveLock(uid, null);
      else {
        setPin("");
        setStep("new");
      }
      return;
    }
    setPin("");
    setMsg("");
    setStep(next);
  }

  async function toggleBiometric(on: boolean) {
    const cur = getLock(uid);
    if (!cur) return;
    if (!on) return saveLock(uid, { ...cur, credentialId: undefined });
    const id = await registerBiometric(user?.email ?? "this phone");
    if (id) saveLock(uid, { ...cur, credentialId: id });
    else setMsg("Fingerprint / face wasn't set up — you can try again with the switch below.");
  }

  if (!uid) return null;
  const title = step === "bio" ? "Unlock with fingerprint / face too?" : step === "confirm" ? "Enter it again" : step === "new" ? `Choose a ${len}-digit PIN` : "Enter your current PIN";

  return (
    <Box>
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Typography>Lock the app on this phone</Typography>
        <Switch
          checked={!!cfg}
          onChange={(e) => {
            if (e.target.checked) {
              setPin("");
              setMsg("");
              setStep("new");
            } else void proveThen("verify-off");
          }}
        />
      </Stack>
      <Typography variant="caption" color="text.secondary" component="p">
        Asks for your PIN or fingerprint when the app opens. Protects against someone using your unlocked phone.
      </Typography>

      {cfg && (
        <Stack spacing={1.5} sx={{ mt: 2 }}>
          {bio ? (
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Stack direction="row" spacing={1} alignItems="center">
                <FingerprintIcon color="action" />
                <Typography>Unlock with fingerprint / face</Typography>
              </Stack>
              <Switch checked={!!cfg.credentialId} onChange={(e) => void toggleBiometric(e.target.checked)} />
            </Stack>
          ) : (
            <Typography variant="caption" color="text.secondary">
              This browser can't use your fingerprint — the PIN is used.
            </Typography>
          )}
          {!step && msg && (
            <Alert severity="warning" onClose={() => setMsg("")}>
              {msg}
            </Alert>
          )}
          <Box>
            <Typography variant="body2" sx={{ mb: 1 }}>
              Lock again after leaving the app for
            </Typography>
            <Stack direction="row" flexWrap="wrap" gap={1}>
              {AFTER.map(([ms, label]) => (
                <Chip
                  key={ms}
                  label={label}
                  color={cfg.afterMs === ms ? "primary" : "default"}
                  variant={cfg.afterMs === ms ? "filled" : "outlined"}
                  onClick={() => saveLock(uid, { ...cfg, afterMs: ms })}
                />
              ))}
            </Stack>
          </Box>
          <Button onClick={() => void proveThen("verify-change")} sx={{ alignSelf: "flex-start", textTransform: "none" }}>
            Change PIN
          </Button>
        </Stack>
      )}

      <Dialog open={!!step} onClose={() => setStep(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ textAlign: "center" }}>{title}</DialogTitle>
        <DialogContent sx={{ pb: 3 }}>
          {msg && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {msg}
            </Alert>
          )}
          {step === "new" && (
            <Stack direction="row" justifyContent="center" spacing={1} sx={{ mb: 2 }}>
              {([4, 6] as const).map((n) => (
                <Chip key={n} size="small" label={`${n} digits`} color={len === n ? "primary" : "default"} onClick={() => { setLen(n); setPin(""); }} />
              ))}
            </Stack>
          )}
          {step === "bio" ? (
            <Stack spacing={2} alignItems="center" sx={{ textAlign: "center" }}>
              <FingerprintIcon sx={{ fontSize: 64 }} color="primary" />
              <Typography variant="body2" color="text.secondary">
                Open AuraOrbit with your fingerprint or face — quicker than the PIN. The PIN still works as a backup.
              </Typography>
              <Stack direction="row" spacing={1}>
                <Button onClick={() => setStep(null)} sx={{ textTransform: "none" }}>
                  Not now
                </Button>
                <Button
                  variant="contained"
                  disableElevation
                  sx={{ textTransform: "none", borderRadius: 5 }}
                  onClick={() => {
                    setStep(null);
                    void toggleBiometric(true);
                  }}
                >
                  Turn on
                </Button>
              </Stack>
            </Stack>
          ) : (
          <PinPad value={pin} length={step === "verify-off" || step === "verify-change" ? (cfg?.pinLength ?? 4) : len} onChange={setPin} shake={shake} />
          )}
          {step === "confirm" && (
            <Typography variant="caption" color="text.secondary" component="p" sx={{ textAlign: "center", mt: 2 }}>
              Forgot your PIN later? Log out and sign in again — that resets App Lock.
            </Typography>
          )}
        </DialogContent>
      </Dialog>
    </Box>
  );
}
