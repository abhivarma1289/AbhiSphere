import { createHash, createHmac, timingSafeEqual } from 'crypto';

/**
 * 🔑 The "Done" / "Snooze" buttons on a notification work WITHOUT logging in, so each notification
 * carries a signed token that allows exactly: this user · this task/loan · for 3 days. Nothing else.
 */
export interface ActionClaims {
  u: string; // user id
  k: 'task' | 'debt' | 'vault';
  id: string;
  exp: number; // ms
}

const key = (secret: string) =>
  createHash('sha256').update(`reminder-actions:${secret}`).digest();

export function signAction(
  claims: Omit<ActionClaims, 'exp'>,
  secret: string,
  ttlMs = 3 * 86_400_000,
): string {
  const body = Buffer.from(
    JSON.stringify({ ...claims, exp: Date.now() + ttlMs }),
  ).toString('base64url');
  const sig = createHmac('sha256', key(secret))
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

export function verifyAction(
  token: string,
  secret: string,
): ActionClaims | null {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = createHmac('sha256', key(secret)).update(body).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return null;
  try {
    const c = JSON.parse(
      Buffer.from(body, 'base64url').toString(),
    ) as ActionClaims;
    if (
      typeof c.u !== 'string' ||
      !/^[a-f0-9]{24}$/.test(c.id) ||
      (c.k !== 'task' && c.k !== 'debt')
    )
      return null;
    return c.exp > Date.now() ? c : null;
  } catch {
    return null;
  }
}
