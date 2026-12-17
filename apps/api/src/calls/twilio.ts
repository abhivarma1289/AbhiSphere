import { createHmac, timingSafeEqual } from 'crypto';

/**
 * ☎️ Tiny Twilio helpers (no SDK): place a call, check that a webhook really came from Twilio,
 * and build TwiML (the XML that tells Twilio what to say / listen for).
 */
export interface TwilioConfig {
  sid: string;
  token: string;
  from: string;
}

/**
 * start a call: Twilio rings `to`. `how` = the TwiML itself (inline — works on trial accounts too)
 * or a URL Twilio asks when answered.
 */
export async function placeCall(
  cfg: TwilioConfig,
  to: string,
  how: { twiml: string } | { url: string },
): Promise<
  { ok: true; sid: string } | { ok: false; code?: number; message: string }
> {
  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(cfg.sid)}/Calls.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${cfg.sid}:${cfg.token}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        To: to,
        From: cfg.from,
        ...('twiml' in how
          ? { Twiml: how.twiml }
          : { Url: how.url, Method: 'POST' }),
      }),
    },
  );
  const body = (await res.json().catch(() => ({}))) as {
    sid?: string;
    code?: number;
    message?: string;
  };
  if (res.ok && body.sid) return { ok: true, sid: body.sid };
  return {
    ok: false,
    code: body.code,
    message: body.message ?? `HTTP ${res.status}`,
  };
}

/**
 * 🔏 Twilio signs every webhook: HMAC-SHA1(auth token, full URL + each POST param name+value, sorted).
 * Anything that isn't signed with OUR token is rejected.
 */
export function validTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, unknown>,
  signature: string | undefined,
): boolean {
  if (!signature) return false;
  const data =
    url +
    Object.keys(params)
      .sort()
      .map((k) => {
        const v = params[k];
        return `${k}${typeof v === 'string' || typeof v === 'number' ? v : ''}`;
      })
      .join('');
  const expected = createHmac('sha1', authToken).update(data).digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

const xml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

export const twiml = (inner: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`;

export const say = (text: string, voice: string) =>
  `<Say voice="${xml(voice)}" language="en-IN">${xml(text)}</Say>`;

/** speak, then listen for an answer (Twilio turns the speech into text and posts it to `action`) */
export const gather = (action: string, prompt: string, voice: string) =>
  `<Gather input="speech" action="${xml(action)}" method="POST" language="en-IN" speechTimeout="auto" ` +
  `hints="done, finished, snooze, later, remind me in 30 minutes, one hour, tomorrow">` +
  say(prompt, voice) +
  `</Gather>`;

export type CallReply =
  | { kind: 'done' }
  | { kind: 'snooze'; minutes: number }
  | { kind: 'unclear' };

/**
 * 🗣️ "done" / "snooze 30 minutes" / "remind me tomorrow" — what you said on the call.
 * Also a few Hindi / Telugu phrases (ho gaya, baad mein, aipoyindi, tarvata).
 */
export function readReply(said: string): CallReply {
  const t = ` ${said.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ')} `;
  const later =
    /\b(snooze|later|remind|again|after|wait|not now|baad|tarvata|taruvata|appudu)\b/.test(
      t,
    );
  const done =
    /\b(done|did it|finished|finish|completed|complete|paid|ho gaya|hogaya|kar diya|aipoyindi|ayipoyindi|chesanu|chesesa)\b/.test(
      t,
    );
  if (
    later ||
    (/\b(\d+)\s*(min|minute|minutes|hour|hours|hr|hrs)\b/.test(t) && !done)
  ) {
    let minutes = 30;
    const m = /\b(\d+)\s*(min|minute|minutes|hour|hours|hr|hrs)\b/.exec(t);
    if (m) minutes = Number(m[1]) * (m[2].startsWith('h') ? 60 : 1);
    else if (/\btomorrow\b|\brepu\b|\bkal\b/.test(t)) minutes = 24 * 60;
    else if (/\bhalf an hour\b|\bhalf hour\b/.test(t)) minutes = 30;
    else if (/\ban hour\b|\bone hour\b/.test(t)) minutes = 60;
    return {
      kind: 'snooze',
      minutes: Math.max(5, Math.min(7 * 24 * 60, minutes)),
    };
  }
  if (done) return { kind: 'done' };
  return { kind: 'unclear' };
}
