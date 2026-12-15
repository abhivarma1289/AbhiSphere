import { getIdToken } from "../../lib/authToken";
import type { Debt, DebtInput, DebtSummary, DebtPerson } from "./types";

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

const post = (path: string, body?: unknown) => authFetch(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

export const listDebts = (status: "open" | "settled" | "all" = "open"): Promise<Debt[]> => authFetch(`/debts?status=${status}`);
export const debtSummary = (): Promise<DebtSummary> => authFetch("/debts/summary");
export const createDebt = (d: DebtInput): Promise<Debt> => post("/debts", d);
export const updateDebt = (id: string, d: Partial<DebtInput>): Promise<Debt> => authFetch(`/debts/${id}`, { method: "PUT", body: JSON.stringify(d) });
export const deleteDebt = (id: string): Promise<{ deleted: boolean }> => authFetch(`/debts/${id}`, { method: "DELETE" });
export const addDebtPayment = (id: string, p: { amount: number; date?: string; note?: string }): Promise<Debt> => post(`/debts/${id}/payments`, p);
export const removeDebtPayment = (id: string, paymentId: string): Promise<Debt> => authFetch(`/debts/${id}/payments/${paymentId}`, { method: "DELETE" });
export const settleDebt = (id: string): Promise<Debt> => post(`/debts/${id}/settle`);

export function splitBill(input: {
  total: number;
  people: DebtPerson[];
  includeMe: boolean;
  logMyShare: boolean;
  category?: string;
  note?: string;
  dueAt?: string | null;
}): Promise<{ share: number; myShare: number }> {
  return post("/debts/split", input);
}
