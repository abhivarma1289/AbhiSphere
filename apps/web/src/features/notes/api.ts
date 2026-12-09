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

/** Upload a document → saved as a note; its chunks become searchable. */
export async function uploadDocument(
  file: File,
): Promise<{ note: Note; chunks: number; embedded: boolean }> {
  const token = await getIdToken();
  const form = new FormData();
  form.append("file", file);
  // NO Content-Type header: the browser sets multipart/form-data + its boundary itself
  const res = await fetch(`${API_URL}/notes/upload`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  if (!res.ok) {
    let message = `Upload failed (HTTP ${res.status})`;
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

/** Retry indexing an uploaded document (after a rate-limit failure). */
export function reindexDocument(id: string): Promise<{ chunks: number; embedded: boolean }> {
  return authFetch(`/notes/${id}/reindex`, { method: "POST" });
}

/** 🎤 A recording → the server transcribes it (AI) and saves it as a note. */
export async function createVoiceNote(
  audio: Blob,
  lang: string,
): Promise<{ note: Note; chunks: number; embedded: boolean }> {
  const token = await getIdToken();
  const form = new FormData();
  form.append("audio", audio, "recording"); // the server decides the type from the mimetype
  form.append("lang", lang);
  const res = await fetch(`${API_URL}/notes/voice`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  if (!res.ok) {
    let message = `Could not save the voice note (HTTP ${res.status})`;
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

/** The ORIGINAL uploaded file as a Blob (needs the token, so no plain <a href>). */
export async function fetchOriginalFile(id: string): Promise<Blob> {
  const token = await getIdToken();
  const res = await fetch(`${API_URL}/notes/${id}/file`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    let message = `Could not open the file (HTTP ${res.status})`;
    try {
      const body = await res.json();
      if (typeof body.message === "string") message = body.message;
    } catch {
      /* not JSON */
    }
    throw new Error(message);
  }
  return res.blob();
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
