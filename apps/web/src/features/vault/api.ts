import { getIdToken } from "../../lib/authToken";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

/** built-in folders — you can add your own (name + an emoji as its logo) */
export const FOLDERS = ["Identity", "Education", "Medical", "Finance", "Insurance", "Vehicle", "Property", "Other"] as const;
export type Folder = string;
export const FOLDER_EMOJI: Record<string, string> = {
  Identity: "🪪",
  Education: "🎓",
  Medical: "🩺",
  Finance: "🏦",
  Insurance: "🛡️",
  Vehicle: "🚗",
  Property: "🏠",
  Other: "📁",
};
export interface CustomFolder {
  name: string;
  emoji: string;
}

export interface VaultFile {
  _id: string;
  name: string;
  mimeType: string;
  size: number;
  addedAt: string;
}
export interface VaultDoc {
  _id: string;
  title: string;
  folder: Folder;
  number: string;
  notes: string;
  issuedAt?: string;
  expiresAt?: string;
  files: VaultFile[];
  updatedAt: string;
}
export interface VaultInput {
  title: string;
  folder: Folder;
  number?: string;
  notes?: string;
  issuedAt?: string | null;
  expiresAt?: string | null;
}
export interface VaultSummary {
  ready: boolean;
  customFolders: CustomFolder[];
  folders: Record<string, number>;
  expiringSoon: { _id: string; title: string; folder: Folder; expiresAt: string }[];
}

async function call(path: string, init: RequestInit = {}) {
  const token = await getIdToken();
  const headers = new Headers(init.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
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
  return res;
}

export const vaultSummary = async (): Promise<VaultSummary> => (await call("/vault/summary")).json();
export const listVault = async (folder?: Folder): Promise<VaultDoc[]> => (await call(`/vault${folder ? `?folder=${encodeURIComponent(folder)}` : ""}`)).json();
export const saveVaultFolders = async (folders: CustomFolder[]): Promise<{ customFolders: CustomFolder[]; moved: number }> =>
  (await call("/vault/folders", { method: "PUT", body: JSON.stringify({ folders }) })).json();
export const getVaultDoc = async (id: string): Promise<VaultDoc> => (await call(`/vault/${id}`)).json();
export const createVaultDoc = async (d: VaultInput): Promise<VaultDoc> => (await call("/vault", { method: "POST", body: JSON.stringify(d) })).json();
export const updateVaultDoc = async (id: string, d: Partial<VaultInput>): Promise<VaultDoc> =>
  (await call(`/vault/${id}`, { method: "PUT", body: JSON.stringify(d) })).json();
export const deleteVaultDoc = async (id: string) => (await call(`/vault/${id}`, { method: "DELETE" })).json();

export async function addVaultFile(id: string, file: File): Promise<VaultDoc> {
  const form = new FormData();
  form.append("file", file);
  return (await call(`/vault/${id}/files`, { method: "POST", body: form })).json();
}
export const deleteVaultFile = async (id: string, fileId: string): Promise<VaultDoc> => (await call(`/vault/${id}/files/${fileId}`, { method: "DELETE" })).json();

/** 🔓 the decrypted file, kept only in memory (a blob) — never cached on disk */
export async function fetchVaultFile(id: string, f: VaultFile): Promise<File> {
  const blob = await (await call(`/vault/${id}/files/${f._id}`)).blob();
  return new File([blob], f.name, { type: f.mimeType });
}
