import { AiError } from './providers/chat-provider';
import { serverRetryDelayMs, withAiRetry } from './retry';

describe('withAiRetry', () => {
  const waits: number[] = [];
  const sleep = (ms: number) => {
    waits.push(ms);
    return Promise.resolve();
  };
  beforeEach(() => (waits.length = 0));

  it('retries a 429, then succeeds', async () => {
    let calls = 0;
    const fn = () =>
      ++calls < 3
        ? Promise.reject(new AiError('rate_limit', 'quota'))
        : Promise.resolve('ok');
    await expect(withAiRetry(fn, { label: 't', sleep })).resolves.toBe('ok');
    expect(calls).toBe(3);
    expect(waits[0]).toBeGreaterThanOrEqual(2000); // 2s…
    expect(waits[1]).toBeGreaterThanOrEqual(4000); // …then 4s (exponential)
  });

  it('uses the server retryDelay when Gemini gives one', async () => {
    let calls = 0;
    const fn = () =>
      ++calls === 1
        ? Promise.reject(new AiError('rate_limit', '{"retryDelay": "37s"}'))
        : Promise.resolve('ok');
    await withAiRetry(fn, { label: 't', sleep });
    expect(waits[0]).toBeGreaterThanOrEqual(37000);
  });

  it('does NOT retry a bad request', async () => {
    let calls = 0;
    const fn = () => {
      calls++;
      return Promise.reject(new AiError('invalid_request', 'bad'));
    };
    await expect(withAiRetry(fn, { label: 't', sleep })).rejects.toThrow('bad');
    expect(calls).toBe(1);
  });

  it('gives up after `retries` and rethrows', async () => {
    let calls = 0;
    const fn = () => {
      calls++;
      return Promise.reject(new AiError('unavailable', 'down'));
    };
    await expect(
      withAiRetry(fn, { label: 't', retries: 2, sleep }),
    ).rejects.toThrow('down');
    expect(calls).toBe(3); // 1 try + 2 retries
  });

  it('parses retryDelay', () => {
    expect(serverRetryDelayMs('"retryDelay":"12.5s"')).toBe(12500);
    expect(serverRetryDelayMs('no hint')).toBeUndefined();
  });
});
