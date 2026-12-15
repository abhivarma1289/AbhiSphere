import { getIdToken } from "../../lib/authToken";
import { streamSse, type StreamHandlers } from "../ai/api";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

export type ChatRole = "user" | "assistant";

/** A note the AI was given for an answer ("Use my notes"), shown as [1], [2]… */
export interface MessageSource {
  noteId: string;
  title: string;
}

export interface ChatMessage {
  role: ChatRole;
  content: string;
  createdAt?: string;
  sources?: MessageSource[];
}

/** A chat in the list (no messages — those load when you open it). */
export interface ConversationSummary {
  _id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface Conversation extends ConversationSummary {
  messages: ChatMessage[];
}

async function authFetch(path: string, init: RequestInit = {}) {
  const token = await getIdToken();
  const headers = new Headers(init.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (!res.ok) {
    let message = `Request failed (HTTP ${res.status})`;
    try {
      const body = await res.json();
      if (typeof body.message === "string") message = body.message;
    } catch {
      /* not JSON */
    }
    throw new Error(message);
  }
  return res.json();
}

export function listConversations(): Promise<ConversationSummary[]> {
  return authFetch("/conversations");
}

export function getConversation(id: string): Promise<Conversation> {
  return authFetch(`/conversations/${id}`);
}

export function deleteConversation(id: string): Promise<{ ok: boolean }> {
  return authFetch(`/conversations/${id}`, { method: "DELETE" });
}

export function deleteAllConversations(): Promise<{ deleted: number }> {
  return authFetch("/conversations", { method: "DELETE" });
}

/**
 * Send a message and stream the reply.
 * No conversationId = new chat; its id arrives via handlers.onMeta.
 */
export function streamChatMessage(
  body: { conversationId?: string; message: string; useNotes?: boolean },
  handlers: StreamHandlers,
  signal: AbortSignal,
): Promise<void> {
  return streamSse("/conversations/messages/stream", body, handlers, signal);
}

/** 🎧 Voice chat: one recorded turn → the words Gemini heard ('' = nothing said). Nothing is saved. */
export async function transcribeSpeech(clip: Blob, lang: string, signal?: AbortSignal): Promise<string> {
  const token = await getIdToken();
  const form = new FormData();
  form.append("audio", clip, "turn");
  form.append("lang", lang);
  const res = await fetch(`${API_URL}/ai/transcribe`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
    signal,
  });
  if (!res.ok) {
    let message = `Couldn't hear that (HTTP ${res.status})`;
    try {
      const body = await res.json();
      if (typeof body.message === "string") message = body.message;
    } catch {
      /* not JSON */
    }
    throw new Error(message);
  }
  const body = (await res.json()) as { text?: unknown };
  return typeof body.text === "string" ? body.text : "";
}
