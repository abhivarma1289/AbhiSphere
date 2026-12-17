import { getIdToken } from "../../lib/authToken";

/**
 * 🔔 Turn reminders into real phone notifications (Web Push).
 *   1. register the service worker (public/sw.js) — it shows notifications when the app is closed
 *   2. ask permission → the browser gives us a push "address" for this device
 *   3. send that address to our server (it's linked to MY account)
 */
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";
const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && !!VAPID_PUBLIC_KEY;

/** the service worker gets the API address in its URL (it can't read our env) */
export function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register(`/sw.js?api=${encodeURIComponent(API_URL)}`).catch(() => {
    /* not fatal — notifications just won't work */
  });
}

async function call(path: string, method: string, body?: unknown) {
  const token = await getIdToken();
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Request failed (HTTP ${res.status})`);
  return res.json();
}

const keyBytes = (base64url: string) => {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

async function registration() {
  registerServiceWorker();
  return navigator.serviceWorker.ready;
}

/** is THIS device getting notifications? */
export async function pushState(): Promise<"unsupported" | "blocked" | "on" | "off"> {
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

export async function enablePush(): Promise<"on" | "blocked"> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "blocked";
  const reg = await registration();
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY!) }));
  const json = sub.toJSON();
  await call("/push/subscribe", "POST", { endpoint: json.endpoint, keys: json.keys, userAgent: navigator.userAgent.slice(0, 300) });
  return "on";
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await call("/push/subscribe", "DELETE", { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
}

/** 📞 this device: reminders as a ringing "Reminder call" (Answer → talk to the AI) */
export async function getCallStyle(): Promise<boolean> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return false;
  const s = await call(`/push/status?${new URLSearchParams({ endpoint: sub.endpoint })}`, "GET");
  return !!s.callStyle;
}
export async function setCallStyle(on: boolean): Promise<boolean> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return false;
  const r = await call("/push/call-style", "POST", { endpoint: sub.endpoint, on });
  return !!r.found && on;
}

export const sendTestCall = (): Promise<{ sent: number; reason?: string }> => call("/push/test-call", "POST");
export const sendTestPush = (): Promise<{ sent: number }> => call("/push/test", "POST");
