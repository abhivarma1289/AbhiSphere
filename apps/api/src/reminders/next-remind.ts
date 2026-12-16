/**
 * ⏰ "When is the NEXT reminder?" — pure functions (no database), so they're easy to test.
 *
 * Every task / loan keeps one `nextRemindAt`. The scheduler (every minute) sends what's due,
 * then asks these functions for the next time AFTER now. No list of future reminders is stored.
 */

export interface RemindSettings {
  atDue: boolean;
  before: number[]; // minutes before due
  everyMin?: number; // repeat every N minutes…
  until?: 'done' | 'due'; // …until done, or until the due time
  custom: Date[];
}

const MIN = 60_000;
const IST = 330 * MIN; // India (+05:30) — the app's timezone for now
export const QUIET_FROM = 22; // 10 PM …
export const QUIET_TO = 7; // … 7 AM: repeats wait until morning

/** a REPEAT that lands at night → 7 AM (reminders you set exactly — at due, before, custom — are never moved) */
export function outOfQuietHours(t: number): number {
  const local = new Date(t + IST);
  const h = local.getUTCHours();
  if (h >= QUIET_TO && h < QUIET_FROM) return t;
  const morning = new Date(local);
  morning.setUTCHours(QUIET_TO, 0, 0, 0);
  if (h >= QUIET_FROM) morning.setUTCDate(morning.getUTCDate() + 1);
  return morning.getTime() - IST;
}

/**
 * A task's next reminder strictly after `after`.
 *   no settings → just "at the due time"
 *   snoozeUntil (from the notification's "Snooze") → that time wins if it's sooner
 * Returns undefined when nothing is left to remind.
 */
export function nextTaskRemind(
  task: {
    dueAt?: Date;
    remind?: RemindSettings;
    snoozeUntil?: Date;
    createdAt?: Date;
  },
  after: Date,
): Date | undefined {
  const t0 = after.getTime();
  const due = task.dueAt?.getTime();
  const r = task.remind ?? { atDue: true, before: [], custom: [] };
  const candidates: number[] = [];

  if (due !== undefined) {
    if (r.atDue) candidates.push(due);
    for (const b of r.before) candidates.push(due - b * MIN);
  }
  for (const c of r.custom) candidates.push(new Date(c).getTime());
  if (task.snoozeUntil) candidates.push(task.snoozeUntil.getTime());

  // 🔁 repeats
  if (r.everyMin && r.everyMin > 0) {
    const step = r.everyMin * MIN;
    if (r.until === 'due') {
      // every N counting BACK from the due time: due − N, due − 2N … (only up to the due time)
      if (due !== undefined && due > t0) {
        const k = Math.floor((due - t0) / step); // the furthest step still after `after`
        const t = due - k * step;
        candidates.push(outOfQuietHours(t > t0 ? t : t + step));
      }
    } else {
      // every N from the due time (or from when it was created) until it's done — forever
      const anchor = due ?? task.createdAt?.getTime() ?? t0;
      if (anchor > t0) candidates.push(anchor);
      else
        candidates.push(
          outOfQuietHours(
            anchor + (Math.floor((t0 - anchor) / step) + 1) * step,
          ),
        );
    }
  }

  const next = candidates.filter((t) => t > t0).sort((a, b) => a - b)[0];
  return next === undefined ? undefined : new Date(next);
}

/**
 * A loan's next reminder: 1 day before the return date, on the day, then 3 and 7 days late.
 */
export function nextDebtRemind(
  debt: { dueAt?: Date; snoozeUntil?: Date },
  after: Date,
): Date | undefined {
  const t0 = after.getTime();
  const candidates: number[] = [];
  if (debt.dueAt) {
    const due = debt.dueAt.getTime();
    for (const d of [-1, 0, 3, 7]) candidates.push(due + d * 24 * 60 * MIN);
  }
  if (debt.snoozeUntil) candidates.push(debt.snoozeUntil.getTime());
  const next = candidates.filter((t) => t > t0).sort((a, b) => a - b)[0];
  return next === undefined ? undefined : new Date(next);
}

/** 🗂️ A vault document's next expiry reminder: 30, 7 and 1 day before, and on the day (same time of day as expiresAt). */
export function nextExpiryRemind(
  expiresAt: Date,
  after: Date,
): Date | undefined {
  const t0 = after.getTime();
  const day = 24 * 60 * MIN;
  const next = [-30, -7, -1, 0]
    .map((d) => expiresAt.getTime() + d * day)
    .filter((t) => t > t0)
    .sort((a, b) => a - b)[0];
  return next === undefined ? undefined : new Date(next);
}
