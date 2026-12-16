export type ExpenseType = "debit" | "credit";

/** 💸 one money entry — debit = spent, credit = received */
export interface Expense {
  _id: string;
  type: ExpenseType;
  amount: number;
  currency: string;
  category: string;
  note: string;
  /** who got / sent the money (statements fill this) */
  merchant?: string;
  /** which bank / card */
  account?: string;
  date: string;
  /** true = only the day is known (statement without times) → don't show a time */
  noTime?: boolean;
  source?: "manual" | "chat" | "import" | "sync";
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseInput {
  type: ExpenseType;
  amount: number;
  category: string;
  note: string;
  date: string; // ISO
  noTime?: boolean;
  account?: string;
}

export interface CustomCategory {
  name: string;
  emoji: string;
  type: "debit" | "credit" | "both";
}

/** ⚙️ my own categories + bank accounts */
export interface ExpenseSettings {
  categories: CustomCategory[];
  accounts: string[];
}

export interface TrendPoint {
  month: string; // "2026-10"
  debit: number;
  credit: number;
}

/** 🧾 one statement row on the review screen */
export interface ParsedTransaction {
  date: string; // YYYY-MM-DD
  time?: string; // HH:MM
  amount: number;
  type: ExpenseType;
  merchant: string;
  note: string;
  category: string;
  duplicate: boolean;
  learned: boolean;
}

export interface ExpenseSummary {
  credit: number;
  debit: number;
  savings: number;
  count: number;
  byCategory: { category: string; total: number; count: number }[];
  byAccount: { account: string; debit: number; credit: number; count: number }[];
}

export const DEBIT_CATEGORIES = [
  "Food",
  "Groceries",
  "Transport",
  "Fuel",
  "Shopping",
  "Bills",
  "Rent",
  "Health",
  "Education",
  "Entertainment",
  "Travel",
  "Family",
  "Transfer",
  "Other",
];
export const CREDIT_CATEGORIES = ["Salary", "Refund", "Gift", "Interest", "Transfer", "Other"];

/** money between your own accounts — not counted as spending / income */
export const TRANSFER = "Transfer";

export const CATEGORY_EMOJI: Record<string, string> = {
  Food: "🍽️",
  Groceries: "🛒",
  Transport: "🚕",
  Fuel: "⛽",
  Shopping: "🛍️",
  Bills: "🧾",
  Rent: "🏠",
  Health: "💊",
  Education: "📚",
  Entertainment: "🎬",
  Travel: "✈️",
  Family: "👨‍👩‍👧",
  Salary: "💼",
  Refund: "↩️",
  Gift: "🎁",
  Interest: "🏦",
  Transfer: "🔁",
  Other: "💸",
};

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
/** 250 → "₹250" · 50000 → "₹50,000" · 12.5 → "₹12.5" */
export const money = (n: number) => inr.format(n);
