import { getIdToken } from "../../lib/authToken";
import type { Expense, ExpenseInput, ExpenseSummary, ParsedTransaction } from "./types";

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

/** a month in MY timezone → the exact start / end instants the server filters by */
export function monthRange(month: Date): { from: string; to: string } {
  const from = new Date(month.getFullYear(), month.getMonth(), 1);
  const to = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  return { from: from.toISOString(), to: to.toISOString() };
}

export function listExpenses(range: { from: string; to: string }): Promise<{ items: Expense[]; total: number }> {
  return authFetch(`/expenses?${new URLSearchParams({ ...range, limit: "500" })}`);
}

export function expenseSummary(range: { from: string; to: string }): Promise<ExpenseSummary> {
  return authFetch(`/expenses/summary?${new URLSearchParams(range)}`);
}

export function createExpense(input: ExpenseInput): Promise<Expense> {
  return authFetch("/expenses", { method: "POST", body: JSON.stringify(input) });
}

export function updateExpense(id: string, input: Partial<ExpenseInput>): Promise<Expense> {
  return authFetch(`/expenses/${id}`, { method: "PUT", body: JSON.stringify(input) });
}

export function deleteExpense(id: string): Promise<{ deleted: boolean }> {
  return authFetch(`/expenses/${id}`, { method: "DELETE" });
}

/** An error the server marked with a code (e.g. the PDF needs a password). */
export class CodedError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

/** 🧾 statement file → rows to review (nothing is saved yet). The file isn't stored. */
export async function parseStatement(
  file: File,
  password?: string,
): Promise<{ transactions: ParsedTransaction[]; ocr: boolean; truncated: boolean }> {
  const token = await getIdToken();
  const form = new FormData();
  form.append("file", file);
  if (password) form.append("password", password);
  const res = await fetch(`${API_URL}/expenses/import/parse`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = Array.isArray(body.message) ? body.message.join(", ") : body.message;
    throw new CodedError(typeof msg === "string" ? msg : `Couldn't read the statement (HTTP ${res.status})`, body.code);
  }
  return body;
}

/** ✅ save the rows I ticked (the app also learns my categories) */
export function importTransactions(
  items: Pick<ParsedTransaction, "date" | "time" | "amount" | "type" | "merchant" | "note" | "category">[],
): Promise<{ imported: number }> {
  return authFetch("/expenses/import", { method: "POST", body: JSON.stringify({ items }) });
}
