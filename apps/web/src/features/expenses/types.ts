export type ExpenseType = "debit" | "credit";

/** 💸 one money entry — debit = spent, credit = received */
export interface Expense {
  _id: string;
  type: ExpenseType;
  amount: number;
  currency: string;
  category: string;
  note: string;
  date: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseInput {
  type: ExpenseType;
  amount: number;
  category: string;
  note: string;
  date: string; // ISO
}

export interface ExpenseSummary {
  credit: number;
  debit: number;
  savings: number;
  count: number;
  byCategory: { category: string; total: number; count: number }[];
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
  "Other",
];
export const CREDIT_CATEGORIES = ["Salary", "Refund", "Gift", "Interest", "Other"];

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
  Other: "💸",
};

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
/** 250 → "₹250" · 50000 → "₹50,000" · 12.5 → "₹12.5" */
export const money = (n: number) => inr.format(n);
