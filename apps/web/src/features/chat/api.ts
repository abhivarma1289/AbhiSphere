import { getIdToken } from "../../lib/authToken";
import { streamSse, type StreamHandlers } from "../ai/api";
import type { Remind } from "../notes/types";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

export type ChatRole = "user" | "assistant";

/** A note the AI was given for an answer ("Use my notes"), shown as [1], [2]… */
export interface MessageSource {
  noteId: string;
  title: string;
}

/** ✍️ Something the AI proposed to save — a card with Save / Cancel. Nothing is saved until you confirm. */
export interface ChatAction {
  id: string;
  kind: "create_task" | "create_note" | "complete_task" | "add_expense" | "add_debt";
  title: string;
  content?: string;
  dueAt?: string;
  priority?: "low" | "medium" | "high";
  /** create_task: 🔔 reminder settings the AI proposed */
  remind?: Remind;
  noteId?: string;
  /** add_expense: 💸 */
  amount?: number;
  expenseType?: "debit" | "credit";
  category?: string;
  date?: string;
  /** add_debt: 🤝 */
  person?: string;
  debtDirection?: "borrowed" | "lent";
  status: "pending" | "saving" | "saved" | "cancelled";
  resultNoteId?: string;
}

export interface ChatMessage {
  role: ChatRole;
  content: string;
  createdAt?: string;
  sources?: MessageSource[];
  actions?: ChatAction[];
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

/** ✍️ Save / Cancel a proposal card. The server saves ITS OWN copy of the proposal. */
export function decideAction(
  conversationId: string,
  actionId: string,
  decision: "save" | "cancel",
): Promise<{ status: ChatAction["status"]; noteId?: string }> {
  return authFetch(`/conversations/${conversationId}/actions/${actionId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision }),
  });
}

/** 🏷️ Ask the server to name a new chat with AI (after its first answer). */
export function titleConversation(id: string): Promise<{ title: string }> {
  return authFetch(`/conversations/${id}/title`, { method: "POST" });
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
