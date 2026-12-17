import { createHmac } from 'crypto';
import { readReply, twiml, say, validTwilioSignature } from './twilio';

describe('readReply (what you said on the call)', () => {
  it.each([
    ['Done', { kind: 'done' }],
    ['yes I finished it', { kind: 'done' }],
    ['ho gaya', { kind: 'done' }],
    ['aipoyindi', { kind: 'done' }],
    ['snooze', { kind: 'snooze', minutes: 30 }],
    ['remind me in 10 minutes', { kind: 'snooze', minutes: 10 }],
    ['remind me after 2 hours', { kind: 'snooze', minutes: 120 }],
    ['later', { kind: 'snooze', minutes: 30 }],
    ['remind me tomorrow', { kind: 'snooze', minutes: 1440 }],
    ['baad mein', { kind: 'snooze', minutes: 30 }],
    ['an hour please, remind me', { kind: 'snooze', minutes: 60 }],
    ['what?', { kind: 'unclear' }],
    ['', { kind: 'unclear' }],
  ])('%s', (said, want) => expect(readReply(said)).toEqual(want));

  it('"not done, remind me later" is a snooze, not done', () =>
    expect(readReply('not done yet, remind me later').kind).toBe('snooze'));
});

describe('validTwilioSignature', () => {
  const token = 'test-auth-token';
  const url = 'https://api.example.com/calls/twilio/gather?t=abc&n=1';
  const params = {
    SpeechResult: 'done',
    CallSid: 'CA123',
    From: '+15005550006',
  };
  const sign = (u: string, p: Record<string, string>) =>
    createHmac('sha1', token)
      .update(
        u +
          Object.keys(p)
            .sort()
            .map((k) => k + p[k])
            .join(''),
      )
      .digest('base64');

  it('accepts a real Twilio signature', () =>
    expect(validTwilioSignature(token, url, params, sign(url, params))).toBe(
      true,
    ));
  it('rejects a changed parameter', () =>
    expect(
      validTwilioSignature(
        token,
        url,
        { ...params, SpeechResult: 'snooze' },
        sign(url, params),
      ),
    ).toBe(false));
  it("rejects a different URL (e.g. someone else's token)", () =>
    expect(
      validTwilioSignature(
        token,
        url.replace('abc', 'xyz'),
        params,
        sign(url, params),
      ),
    ).toBe(false));
  it('rejects no signature', () =>
    expect(validTwilioSignature(token, url, params, undefined)).toBe(false));
});

describe('TwiML', () => {
  it('escapes what it says', () =>
    expect(twiml(say('Pay <Ravi> & co', 'Polly.Kajal-Neural'))).toContain(
      'Pay &lt;Ravi&gt; &amp; co',
    ));
});
