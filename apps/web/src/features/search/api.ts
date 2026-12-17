import { getIdToken } from "../../lib/authToken";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

export interface SearchResults {
  notes: { _id: string; title: string; content: string; kind: "note" | "task" | "voice" | "document"; todo?: { done: boolean; dueAt?: string } }[];
  expenses: { _id: string; type: "debit" | "credit"; amount: number; category: string; merchant?: string; note: string; account?: string; date: string; noTime?: boolean }[];
  debts: { _id: string; direction: "borrowed" | "lent"; person: string; amount: number; remaining: number; note: string; settled: boolean; dueAt?: string }[];
  chats: { conversationId: string; title: string; updatedAt: string; snippet: string }[];
  /** 🗂️ vault: what matched (title / number / notes / file name) — never the secret itself */
  documents?: { _id: string; title: string; folder: string; matched: string[]; expiresAt?: string }[];
}

/** 🔎 one box → notes · tasks · expenses · lend & borrow · chats · vault documents */
export async function searchEverything(q: string, signal?: AbortSignal): Promise<SearchResults> {
  const token = await getIdToken();
  const res = await fetch(`${API_URL}/search?${new URLSearchParams({ q })}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal,
  });
  if (!res.ok) throw new Error(`Search failed (HTTP ${res.status})`);
  return res.json();
}
