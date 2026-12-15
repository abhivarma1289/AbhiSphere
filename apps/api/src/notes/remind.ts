/**
 * 🔔 Reminder settings for a task (N13). Stored now (Wave 3) — DELIVERED from Wave 5
 * (the always-on scheduler + push notifications read exactly these fields).
 *
 *   atDue    → ping at the due time
 *   before   → ping N minutes before it (10 · 30 · 60 · 1440 = 1 day)
 *   everyMin → keep pinging every N minutes …
 *   until    → … 'done' = from the due time until you tick it off · 'due' = up to the due time
 *   custom   → extra exact times
 *
 * No `remind` on a task = the default: just "at the due time".
 */
export const BEFORE_OPTIONS = [10, 30, 60, 1440] as const;
export const MIN_EVERY = 15; // minutes — no spamming every minute
export const MAX_EVERY = 1440; // once a day
export const MAX_CUSTOM = 5;

export interface RemindInput {
  atDue?: boolean;
  before?: number[];
  everyMin?: number | null;
  until?: 'done' | 'due';
  custom?: (string | Date)[];
}

export interface RemindValue {
  atDue: boolean;
  before: number[];
  everyMin?: number;
  until?: 'done' | 'due';
  custom: Date[];
}

/** Cleans what the editor / the AI sent: known options only, no duplicates, sorted, capped. */
export function normalizeRemind(input: RemindInput): RemindValue {
  const before = [...new Set(input.before ?? [])]
    .filter((m) => (BEFORE_OPTIONS as readonly number[]).includes(m))
    .sort((a, b) => b - a); // furthest first: 1 day, 1 h, 30 min…
  const every =
    typeof input.everyMin === 'number' && Number.isFinite(input.everyMin)
      ? Math.min(MAX_EVERY, Math.max(MIN_EVERY, Math.round(input.everyMin)))
      : undefined;
  const custom = [
    ...new Set(
      (input.custom ?? [])
        .map((c) => new Date(c))
        .filter((d) => !isNaN(d.getTime()))
        .map((d) => d.getTime()),
    ),
  ]
    .sort((a, b) => a - b)
    .slice(0, MAX_CUSTOM)
    .map((t) => new Date(t));
  return {
    atDue: input.atDue ?? true,
    before,
    ...(every
      ? { everyMin: every, until: input.until === 'due' ? 'due' : 'done' }
      : {}),
    custom,
  };
}

const span = (min: number) =>
  min % 1440 === 0
    ? `${min / 1440} day${min > 1440 ? 's' : ''}`
    : min % 60 === 0
      ? `${min / 60} h`
      : `${min} min`;

/** "at due time · 30 min before · every 1 h until done" — for the AI and logs-free summaries. */
export function describeRemind(
  r: RemindValue | undefined,
  hasDue: boolean,
): string {
  if (!r) return hasDue ? 'at the due time' : 'none';
  const parts: string[] = [];
  if (hasDue && r.atDue) parts.push('at the due time');
  if (hasDue) for (const b of r.before) parts.push(`${span(b)} before`);
  if (r.everyMin)
    parts.push(
      `every ${span(r.everyMin)} until ${r.until === 'due' ? 'the due time' : 'done'}`,
    );
  if (r.custom.length) parts.push(`${r.custom.length} custom time(s)`);
  return parts.join(', ') || 'none';
}
