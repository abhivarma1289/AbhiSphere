import { getIdToken } from "../../../lib/authToken";
import type { ChatAction } from "../../chat/api";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

async function post<T>(path: string, body: unknown): Promise<T> {
  const token = await getIdToken();
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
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

export type LiveVoiceName = "Zephyr" | "Kore" | "Puck" | "Charon";

/** 🎙️ a short-lived, single-use pass for Gemini Live (our API key never reaches the phone) */
export type CallKind = "task" | "debt" | "vault";
export const startLive = (opts: { voice: LiveVoiceName; useNotes: boolean; assistantName: string; callKind?: CallKind; callId?: string }) =>
  post<{ token: string; model: string; conversationId: string; expiresAt: string; call: { kind: CallKind; id: string; title: string; text: string } | null }>("/voice/live/start", opts);

/** a tool the AI called → OUR server checks + runs it (for me only) */
export const liveTool = (conversationId: string, name: string, args: Record<string, unknown>) =>
  post<{ result: unknown; action?: ChatAction; decided?: { id: string; status: ChatAction["status"]; noteId?: string } }>(
    `/voice/live/${conversationId}/tool`,
    { name, args },
  );

export const saveLiveTranscript = (conversationId: string, turns: { role: "user" | "assistant"; text: string }[]) =>
  post<{ saved: number; deleted?: boolean }>(`/voice/live/${conversationId}/transcript`, { turns });
