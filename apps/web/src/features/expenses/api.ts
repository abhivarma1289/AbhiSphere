import { getIdToken } from "../../lib/authToken";
import type { Expense, ExpenseInput, ExpenseSummary } from "./types";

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
