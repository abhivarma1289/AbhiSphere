import { getIdToken } from "../../lib/authToken";
import type { Note, NoteInput, Paginated, SearchHit } from "./types";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

async function authFetch(path: string, init: RequestInit = {}) {
  const token = await getIdToken();
  const headers = new Headers(init.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  headers.set("Content-Type", "application/json");
  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (!res.ok) {
    let message = `Request failed (HTTP ${res.status})`;
    try {
      const body = await res.json();
      if (Array.isArray(body.message)) message = body.message.join(", ");
      else if (typeof body.message === "string") message = body.message;
    } catch {
      /* not JSON */
    }
    throw new Error(message);
  }
  return res.json();
}

export function listNotes(tag?: string): Promise<Paginated<Note>> {
  const qs = tag ? `?tag=${encodeURIComponent(tag)}` : "";
  return authFetch(`/notes${qs}`);
}

export function getNote(id: string): Promise<Note> {
  return authFetch(`/notes/${id}`);
}

export function createNote(input: NoteInput): Promise<Note> {
  return authFetch("/notes", { method: "POST", body: JSON.stringify(input) });
}

export function updateNote(id: string, input: Partial<NoteInput>): Promise<Note> {
  return authFetch(`/notes/${id}`, { method: "PUT", body: JSON.stringify(input) });
}

export function deleteNote(id: string): Promise<{ ok: boolean }> {
  return authFetch(`/notes/${id}`, { method: "DELETE" });
}

/** Search by MEANING (embeddings), not by exact words. Only returns related notes. */
export function searchNotes(q: string, limit = 10): Promise<{ items: SearchHit[] }> {
  return authFetch(`/notes/search?q=${encodeURIComponent(q)}&limit=${limit}`);
}
