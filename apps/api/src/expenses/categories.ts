/** Suggested categories (the user may type their own too). Shared with the AI tool descriptions. */
export const DEBIT_CATEGORIES = [
  'Food',
  'Groceries',
  'Transport',
  'Fuel',
  'Shopping',
  'Bills',
  'Rent',
  'Health',
  'Education',
  'Entertainment',
  'Travel',
  'Family',
  'Transfer',
  'Other',
];
export const CREDIT_CATEGORIES = [
  'Salary',
  'Refund',
  'Gift',
  'Interest',
  'Transfer',
  'Other',
];

/**
 * Money moved between your OWN accounts (savings → current, paying your credit-card bill…).
 * Not real spending or income → left out of the month's totals.
 */
export const TRANSFER = 'Transfer';

/** "UPI/RAVI KIRANA STORE/" → "ravikiranastore" — so the same shop always matches */
export const merchantKey = (m: string | undefined) =>
  (m ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 40);

/** what a learned rule is keyed by: money OUT to Amazon (Shopping) ≠ money IN from Amazon (Refund) */
export const ruleKey = (type: string, merchant: string | undefined) => {
  const k = merchantKey(merchant);
  return k && k !== 'self' ? `${type}:${k}` : '';
};

/** "food" → "Food" — so "Food" and "food" don't become two categories */
export function cleanCategory(c: string | undefined): string {
  const t = (c ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
  if (!t) return 'Other';
  const known = [...DEBIT_CATEGORIES, ...CREDIT_CATEGORIES].find(
    (k) => k.toLowerCase() === t.toLowerCase(),
  );
  return known ?? t.charAt(0).toUpperCase() + t.slice(1);
}

/** money is kept to 2 decimals (₹12.50) */
export const roundMoney = (n: number) => Math.round(n * 100) / 100;
