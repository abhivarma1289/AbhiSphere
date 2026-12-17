import { useCallback, useEffect, useRef, useState } from "react";
import { Box, Button, Stack, Typography } from "@mui/material";
import FingerprintIcon from "@mui/icons-material/Fingerprint";
import { getAuth, signOut } from "firebase/auth";
import BrandLogo from "../../components/BrandLogo";
import PinPad from "./PinPad";
import { afterFailure, checkPin, getLock, LOCK_EVENT, saveLock, verifyBiometric, type LockConfig, markSeen, forgetSeen, seenRecently, biometricAvailable, setAppLocked } from "./lock";

/**
 * 🔒 The lock screen. Covers the whole app when:
 *   - the app opens (if App Lock is on), or
 *   - you come back after being away longer than your "lock after" setting.
 * Unlock: fingerprint / face (asked automatically) or the PIN. Forgot it → log out; logging in again resets it.
 */
export default function AppLockGate({ uid }: { uid: string }) {
  const [cfg, setCfg] = useState<LockConfig | null>(() => getLock(uid));
  const [locked, setLocked] = useState(() => {
    const c = getLock(uid);
    return !!c && !seenRecently(uid, c); // 🔄 a refresh while you're using it doesn't lock
  });
  const [bioHere, setBioHere] = useState(false);
  const [pin, setPin] = useState("");
  const [shake, setShake] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [askForgot, setAskForgot] = useState(false);
  const hiddenAt = useRef<number | null>(null);
  const asked = useRef(false); // fingerprint asked once per lock

  // settings changed (turned on / off / new PIN) → follow
  useEffect(() => {
    const reload = () => {
      const c = getLock(uid);
      setCfg(c);
      if (!c) setLocked(false);
    };
    window.addEventListener(LOCK_EVENT, reload);
    return () => window.removeEventListener(LOCK_EVENT, reload);
  }, [uid]);

  // away too long → lock
  useEffect(() => {
    const onVis = () => {
      const c = getLock(uid);
      if (!c) return;
      if (document.visibilityState === "hidden") {
        hiddenAt.current = Date.now();
        if (!lockedRef.current) markSeen(uid); // the moment you left
      }
      else if (hiddenAt.current !== null && Date.now() - hiddenAt.current >= c.afterMs) {
        asked.current = false;
        forgetSeen(uid);
        setPin("");
        setLocked(true);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [uid]);

  // 🔄 "still here" while unlocked + visible (so a refresh doesn't lock)
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  useEffect(() => {
    if (locked || !getLock(uid)) return;
    markSeen(uid);
    const t = window.setInterval(() => document.visibilityState === "visible" && markSeen(uid), 10_000);
    const bye = () => markSeen(uid);
    window.addEventListener("pagehide", bye);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("pagehide", bye);
    };
  }, [locked, uid]);

  useEffect(() => {
    void biometricAvailable().then(setBioHere);
  }, []);

  useEffect(() => {
    setAppLocked(locked && !!cfg);
    return () => setAppLocked(false);
  }, [locked, cfg]);

  // nothing underneath can scroll / be tapped while locked
  useEffect(() => {
    if (!locked) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [locked]);

  const unlock = useCallback(() => {
    const c = getLock(uid);
    if (c && (c.failures || c.blockedUntil)) saveLock(uid, { ...c, failures: 0, blockedUntil: undefined });
    setPin("");
    setLocked(false);
  }, [uid]);

  const tryBiometric = useCallback(async () => {
    const c = getLock(uid);
    if (c?.credentialId && (await verifyBiometric(c.credentialId))) unlock();
  }, [uid, unlock]);

  // 👆 ask for the fingerprint as soon as the lock shows
  useEffect(() => {
    if (!locked || !cfg?.credentialId || asked.current || document.visibilityState !== "visible") return;
    asked.current = true;
    void tryBiometric();
  }, [locked, cfg?.credentialId, tryBiometric]);

  // countdown while blocked
  useEffect(() => {
    if (!locked || !cfg?.blockedUntil) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [locked, cfg?.blockedUntil]);

  // the pad is full → check it
  useEffect(() => {
    if (!cfg || pin.length < cfg.pinLength) return;
    let cancelled = false;
    void checkPin(cfg, pin).then((ok) => {
      if (cancelled) return;
      if (ok) return unlock();
      const next = afterFailure(cfg);
      saveLock(uid, next);
      setCfg(next);
      navigator.vibrate?.([40, 60, 40]);
      setShake(true);
      window.setTimeout(() => {
        setShake(false);
        setPin("");
      }, 420);
    });
    return () => {
      cancelled = true;
    };
  }, [pin, cfg, uid, unlock]);

  if (!locked || !cfg) return null;
  const waitS = cfg.blockedUntil ? Math.max(0, Math.ceil((cfg.blockedUntil - now) / 1000)) : 0;

  return (
    <Box
      role="dialog"
      aria-label="App locked"
      sx={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        bgcolor: "background.default",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 3,
        px: 2,
        pt: "env(safe-area-inset-top)",
        pb: "env(safe-area-inset-bottom)",
      }}
    >
      <Stack alignItems="center" spacing={1}>
        <BrandLogo size={56} />
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          AuraOrbit is locked
        </Typography>
        <Typography variant="body2" color={waitS ? "error.main" : "text.secondary"}>
          {waitS ? `Too many wrong tries — wait ${waitS}s` : cfg.failures ? `Wrong PIN (${cfg.failures})` : "Enter your PIN"}
        </Typography>
      </Stack>

      {cfg.credentialId ? (
        <Button
          size="large"
          variant="contained"
          disableElevation
          startIcon={<FingerprintIcon sx={{ fontSize: "30px !important" }} />}
          onClick={() => void tryBiometric()}
          sx={{ textTransform: "none", borderRadius: 6, px: 3, py: 1.25, fontSize: 16 }}
        >
          Unlock with fingerprint / face
        </Button>
      ) : (
        bioHere && (
          <Typography variant="caption" color="text.secondary" sx={{ textAlign: "center", maxWidth: 300 }}>
            👆 Tip: turn on fingerprint / face in Profile → App Lock to skip the PIN.
          </Typography>
        )
      )}

      <PinPad value={pin} length={cfg.pinLength} onChange={setPin} disabled={waitS > 0} shake={shake} />

      <Stack direction="row" spacing={1}>
        <Button onClick={() => setAskForgot(true)} sx={{ textTransform: "none" }} color="inherit">
          Forgot PIN?
        </Button>
      </Stack>

      {askForgot && (
        <Stack spacing={1} alignItems="center" sx={{ maxWidth: 340, textAlign: "center" }}>
          <Typography variant="body2" color="text.secondary">
            Log out and sign in again with your account — that turns App Lock off on this phone. Nothing in your vault is lost.
          </Typography>
          <Button
            color="error"
            variant="contained"
            disableElevation
            sx={{ textTransform: "none", borderRadius: 5 }}
            onClick={() => {
              saveLock(uid, null);
              void signOut(getAuth());
            }}
          >
            Log out
          </Button>
        </Stack>
      )}
    </Box>
  );
}
