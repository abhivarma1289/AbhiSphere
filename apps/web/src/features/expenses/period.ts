/**
 * 📅 The time window the Expenses page shows: a month, a year, or my own dates.
 * Everything is in MY timezone ("December" = December where I am).
 */
export type Period =
  | { mode: "month"; year: number; month: number } // month 0–11
  | { mode: "year"; year: number }
  | { mode: "custom"; from: string; to: string }; // "2026-10-05" … "2026-11-20" (inclusive)

export type Range = { from: string; to: string }; // ISO instants, `to` exclusive

const day = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const pad = (n: number) => String(n).padStart(2, "0");
export const toDayInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function thisMonth(): Period {
  const now = new Date();
  return { mode: "month", year: now.getFullYear(), month: now.getMonth() };
}

export function rangeOf(p: Period): Range {
  if (p.mode === "month") return { from: new Date(p.year, p.month, 1).toISOString(), to: new Date(p.year, p.month + 1, 1).toISOString() };
  if (p.mode === "year") return { from: new Date(p.year, 0, 1).toISOString(), to: new Date(p.year + 1, 0, 1).toISOString() };
  const end = day(p.to);
  end.setDate(end.getDate() + 1);
  return { from: day(p.from).toISOString(), to: end.toISOString() };
}

/** the window just before (for "vs last month") */
export function previousOf(p: Period): Period {
  if (p.mode === "month") return shift(p, -1);
  if (p.mode === "year") return { mode: "year", year: p.year - 1 };
  const len = Math.round((day(p.to).getTime() - day(p.from).getTime()) / 86_400_000) + 1;
  const to = day(p.from);
  to.setDate(to.getDate() - 1);
  const from = new Date(to);
  from.setDate(from.getDate() - len + 1);
  return { mode: "custom", from: toDayInput(from), to: toDayInput(to) };
}

export function shift(p: Period, n: number): Period {
  if (p.mode === "month") {
    const d = new Date(p.year, p.month + n, 1);
    return { mode: "month", year: d.getFullYear(), month: d.getMonth() };
  }
  if (p.mode === "year") return { mode: "year", year: p.year + n };
  return p;
}

/** can't go into the future */
export function isLatest(p: Period): boolean {
  const now = new Date();
  if (p.mode === "month") return p.year > now.getFullYear() || (p.year === now.getFullYear() && p.month >= now.getMonth());
  if (p.mode === "year") return p.year >= now.getFullYear();
  return true;
}

export function labelOf(p: Period): string {
  if (p.mode === "month") return new Date(p.year, p.month, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  if (p.mode === "year") return String(p.year);
  const f = (s: string) => day(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  return `${f(p.from)} – ${f(p.to)}`;
}

/** "vs last month" · "vs 2025" · "vs previous 30 days" */
export function compareLabel(p: Period): string {
  if (p.mode === "month") return "vs last month";
  if (p.mode === "year") return `vs ${p.year - 1}`;
  const len = Math.round((day(p.to).getTime() - day(p.from).getTime()) / 86_400_000) + 1;
  return `vs previous ${len} days`;
}

/** the months the trend chart shows: month view → the last 6 months · year → its 12 · custom → its own */
export function trendRangeOf(p: Period): Range {
  if (p.mode === "month") return { from: new Date(p.year, p.month - 5, 1).toISOString(), to: new Date(p.year, p.month + 1, 1).toISOString() };
  return rangeOf(p);
}

/** every "YYYY-MM" in the trend window (so empty months still show a bar) */
export function monthsOf(r: Range): string[] {
  const out: string[] = [];
  const d = new Date(r.from);
  d.setDate(1);
  const end = new Date(r.to);
  while (d < end && out.length < 36) {
    out.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
    d.setMonth(d.getMonth() + 1);
  }
  return out;
}
