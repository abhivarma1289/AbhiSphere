import type { User } from "firebase/auth";

/**
 * The name we greet you with — no need to ask:
 *   Google login   → the name from your Google account
 *   Email login    → taken from your email ("abhi.varma@…" → "Abhi")
 *   Changed it in Profile → that name wins
 */
export function nameFromEmail(email?: string | null): string {
  const local = (email ?? "").split("@")[0];
  const first = local.split(/[._\-+\d]+/).find(Boolean) ?? "";
  return first ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase() : "";
}

export function displayNameOf(user: User | null | undefined): string {
  return user?.displayName?.trim() || nameFromEmail(user?.email);
}

export function firstNameOf(user: User | null | undefined): string {
  return displayNameOf(user).split(/\s+/)[0] ?? "";
}
