import { getIdToken } from "../../lib/authToken";
import type { Expense, ExpenseInput, ExpenseSettings, ExpenseSummary, ParsedTransaction, TrendPoint } from "./types";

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

type Range = { from: string; to: string };
/** account: undefined = all · "" = entries without an account */
type Filters = { account?: string; category?: string; sort?: "newest" | "highest" };

const qs = (o: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined) p.set(k, v);
  return p.toString();
};

export function listExpenses(range: Range, f: Filters = {}): Promise<{ items: Expense[]; total: number }> {
  return authFetch(`/expenses?${qs({ ...range, ...f, limit: "500" })}`);
}

export function expenseSummary(range: Range, account?: string): Promise<ExpenseSummary> {
  return authFetch(`/expenses/summary?${qs({ ...range, account })}`);
}

/** my UTC offset as "+05:30" — months are counted in MY timezone */
function tzOffset(): string {
  const m = -new Date().getTimezoneOffset();
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  return `${m >= 0 ? "+" : "-"}${pad(m / 60)}:${pad(m % 60)}`;
}

export function expenseTrend(range: Range, account?: string): Promise<TrendPoint[]> {
  return authFetch(`/expenses/trend?${qs({ ...range, account, tz: tzOffset() })}`);
}

export function getExpenseSettings(): Promise<ExpenseSettings> {
  return authFetch("/expenses/settings");
}

export function saveExpenseSettings(s: Partial<ExpenseSettings>): Promise<ExpenseSettings> {
  return authFetch("/expenses/settings", { method: "PUT", body: JSON.stringify(s) });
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
  account?: string,
): Promise<{ imported: number }> {
  return authFetch("/expenses/import", { method: "POST", body: JSON.stringify({ items, account: account || undefined }) });
}

/** 🗑️ start fresh: delete ALL my expenses (lend & borrow, notes and learned categories stay) */
export function deleteAllExpenses(): Promise<{ deleted: number }> {
  return authFetch("/expenses/all?confirm=DELETE", { method: "DELETE" });
}
