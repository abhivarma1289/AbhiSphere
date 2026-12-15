import type { Note, Remind } from "./types";

/** midnight today / end of today — in the user's own timezone */
export function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
export function endOfToday(): Date {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d;
}

/** "Today 6:00 PM" · "Tomorrow" · "Yesterday" · "Mon 15 Dec" (+ time when it isn't midnight) */
export function friendlyDue(iso: string): string {
  const due = new Date(iso);
  const day = new Date(due);
  day.setHours(0, 0, 0, 0);
  const diff = Math.round((day.getTime() - startOfToday().getTime()) / 86_400_000);
  const label =
    diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff === -1 ? "Yesterday" : day.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  const hasTime = due.getHours() !== 0 || due.getMinutes() !== 0;
  return hasTime ? `${label} ${due.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : label;
}

export type DueState = "overdue" | "today" | "upcoming" | "none";

export function dueState(n: Note): DueState {
  if (!n.todo?.dueAt) return "none";
  const due = new Date(n.todo.dueAt);
  if (due < startOfToday()) return "overdue"; // an earlier day
  if (due <= endOfToday()) {
    const hasTime = due.getHours() !== 0 || due.getMinutes() !== 0;
    return hasTime && due.getTime() < Date.now() ? "overdue" : "today"; // "today 9 AM" at 11 AM = overdue
  }
  return "upcoming";
}

/** "Done today 3:40 PM" · "Done Mon 14 Dec" */
export function doneLabel(iso?: string): string {
  if (!iso) return "Done";
  const d = new Date(iso);
  const today = startOfToday();
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (d >= today) return `Done today ${time}`;
  if (d >= new Date(today.getTime() - 86_400_000)) return `Done yesterday ${time}`;
  return `Done ${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}`;
}

export const PRIORITY_COLOR: Record<string, string> = { high: "#ef4444", medium: "#f59e0b", low: "#10b981" };

/** <input type="datetime-local"> wants "2026-12-12T18:00" in LOCAL time */
export function toLocalInput(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 10 → "10 min" · 60 → "1 h" · 1440 → "1 day" */
export function spanLabel(min: number): string {
  if (min % 1440 === 0) return `${min / 1440} day${min > 1440 ? "s" : ""}`;
  if (min % 60 === 0) return `${min / 60} h`;
  return `${min} min`;
}

/** 🔔 "At due · 30 min before · Every 1 h till done" (no settings = the default "At due time") */
export function remindSummary(r: Remind | undefined, hasDue: boolean): string {
  if (!r) return hasDue ? "At due time" : "No reminder";
  const parts: string[] = [];
  if (hasDue && r.atDue) parts.push("At due");
  if (hasDue) for (const b of r.before) parts.push(`${spanLabel(b)} before`);
  if (r.everyMin) parts.push(`Every ${spanLabel(r.everyMin)} till ${r.until === "due" ? "due" : "done"}`);
  if (r.custom.length) parts.push(`${r.custom.length} custom`);
  return parts.join(" · ") || "No reminder";
}
