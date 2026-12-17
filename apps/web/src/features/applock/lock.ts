/**
 * 🔒 App Lock (Wave 7) — a lock on THIS device: PIN + fingerprint / face (WebAuthn, the passkey standard).
 *
 * What it protects: someone picking up your unlocked phone and opening AuraOrbit.
 * The PIN is never stored — only a salted PBKDF2 hash (slow on purpose, so it can't be guessed quickly).
 * Fingerprint: the phone's own sensor confirms it's you (userVerification: "required"); we keep only the
 * credential's id. Your data itself stays protected on the server by your login.
 */

export interface LockConfig {
  pinHash: string; // base64 PBKDF2-SHA256
  salt: string; // base64
  pinLength: number; // 4 or 6 — the pad submits by itself when it's full
  credentialId?: string; // base64url — fingerprint / face unlock on this device
  afterMs: number; // lock again after being away this long (0 = immediately)
  failures?: number; // wrong PINs in a row
  blockedUntil?: number; // after too many wrong PINs
}

const key = (uid: string) => `aura.lock.${uid}`;
export const LOCK_EVENT = "aura-lock-changed";

export function getLock(uid: string): LockConfig | null {
  try {
    const raw = localStorage.getItem(key(uid));
    return raw ? (JSON.parse(raw) as LockConfig) : null;
  } catch {
    return null;
  }
}

export function saveLock(uid: string, cfg: LockConfig | null) {
  try {
    if (cfg) localStorage.setItem(key(uid), JSON.stringify(cfg));
    else localStorage.removeItem(key(uid));
  } catch {
    /* storage blocked → the lock simply can't be used here */
  }
  window.dispatchEvent(new Event(LOCK_EVENT));
}

// ── 🔒 is the lock screen showing right now? (the wake word stays quiet while it is) ──
let lockedNow = false;
const lockSubs = new Set<() => void>();
export const isAppLocked = () => lockedNow;
export function setAppLocked(v: boolean) {
  if (lockedNow === v) return;
  lockedNow = v;
  lockSubs.forEach((f) => f());
}
export function onAppLockState(f: () => void) {
  lockSubs.add(f);
  return () => {
    lockSubs.delete(f);
  };
}

// ── 🔄 a page refresh isn't "leaving the app" ──
// While unlocked we note "still here" in THIS tab only (sessionStorage — gone when the tab closes).
// After a refresh: seen recently → stay unlocked; away longer than "lock after" → locked.
const seenKey = (uid: string) => `aura.lock.seen.${uid}`;
const RELOAD_GRACE = 30_000;

export function markSeen(uid: string) {
  try {
    sessionStorage.setItem(seenKey(uid), String(Date.now()));
  } catch {
    /* blocked → refresh simply locks */
  }
}

export function forgetSeen(uid: string) {
  try {
    sessionStorage.removeItem(seenKey(uid));
  } catch {
    /* ignore */
  }
}

export function seenRecently(uid: string, cfg: LockConfig): boolean {
  try {
    const at = Number(sessionStorage.getItem(seenKey(uid)));
    return !!at && Date.now() - at >= 0 && Date.now() - at < Math.max(cfg.afterMs, RELOAD_GRACE);
  } catch {
    return false;
  }
}

const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer)));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (buf: ArrayBuffer) => b64(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => fromB64(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));

async function hashPin(pin: string, salt: Uint8Array): Promise<string> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: 210_000 }, material, 256);
  return b64(bits);
}

export async function makePinConfig(pin: string, afterMs: number, credentialId?: string): Promise<LockConfig> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { pinHash: await hashPin(pin, salt), salt: b64(salt), pinLength: pin.length, afterMs, credentialId };
}

/** constant-time-ish compare of the two hashes */
export async function checkPin(cfg: LockConfig, pin: string): Promise<boolean> {
  const h = await hashPin(pin, fromB64(cfg.salt));
  if (h.length !== cfg.pinHash.length) return false;
  let diff = 0;
  for (let i = 0; i < h.length; i++) diff |= h.charCodeAt(i) ^ cfg.pinHash.charCodeAt(i);
  return diff === 0;
}

/** wrong PIN → wait longer each time: from the 4th wrong try 30 s, then 1, 2, 5, 10 min */
export function afterFailure(cfg: LockConfig): LockConfig {
  const failures = (cfg.failures ?? 0) + 1;
  const waits = [0, 0, 0, 0, 30, 60, 120, 300, 600];
  const wait = (waits[Math.min(failures, waits.length - 1)] ?? 600) * 1000;
  return { ...cfg, failures, blockedUntil: wait ? Date.now() + wait : undefined };
}

// ── 👆 fingerprint / face (WebAuthn platform authenticator) ──

export async function biometricAvailable(): Promise<boolean> {
  try {
    return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

/** register this phone's fingerprint / face for unlocking → the credential id (null = cancelled) */
export async function registerBiometric(label: string): Promise<string | null> {
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: "AuraOrbit", id: location.hostname },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: label, displayName: `AuraOrbit unlock (${label})` },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
        timeout: 60_000,
        attestation: "none",
      },
    })) as PublicKeyCredential | null;
    return cred ? b64url(cred.rawId) : null;
  } catch {
    return null;
  }
}

/** ask the phone to confirm it's you (fingerprint / face / screen lock) */
export async function verifyBiometric(credentialId: string): Promise<boolean> {
  try {
    const got = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rpId: location.hostname,
        allowCredentials: [{ type: "public-key", id: fromB64url(credentialId) as BufferSource }],
        userVerification: "required",
        timeout: 60_000,
      },
    });
    return !!got;
  } catch {
    return false;
  }
}
