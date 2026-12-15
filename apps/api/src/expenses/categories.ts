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
  'Other',
];
export const CREDIT_CATEGORIES = [
  'Salary',
  'Refund',
  'Gift',
  'Interest',
  'Other',
];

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
