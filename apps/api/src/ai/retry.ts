import { Logger } from '@nestjs/common';
import { AiError } from './providers/chat-provider';

export interface RetryOptions {
  label: string; // for logs, e.g. "embed batch 2/6" (never the text itself)
  retries?: number; // extra attempts after the first one
  baseDelayMs?: number; // first wait; doubles each time (exponential backoff)
  maxDelayMs?: number; // never wait longer than this in one go
  sleep?: (ms: number) => Promise<void>; // swappable in tests
}

const logger = new Logger('AiRetry');
const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Only "try again later" errors are worth retrying — a bad request stays bad. */
function isRetryable(error: unknown): error is AiError {
  return (
    error instanceof AiError &&
    (error.kind === 'rate_limit' || error.kind === 'unavailable')
  );
}

/** Gemini's 429 says how long to wait: …"retryDelay":"37s"… → 37000 ms. */
export function serverRetryDelayMs(message: string): number | undefined {
  const match = /retryDelay"?\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(message);
  return match ? Math.ceil(Number(match[1]) * 1000) : undefined;
}

/**
 * Runs `fn`; on 429/503 waits and tries again.
 * Wait = the server's own retryDelay if it gave one, else 2s → 4s → 8s…,
 * plus a little random "jitter" so many waiting requests don't all retry at the same instant.
 */
export async function withAiRetry<T>(
  fn: () => Promise<T>,
  {
    label,
    retries = 3,
    baseDelayMs = 2_000,
    maxDelayMs = 60_000,
    sleep = defaultSleep,
  }: RetryOptions,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (!isRetryable(error) || attempt >= retries) throw error;

      const backoff = baseDelayMs * 2 ** attempt;
      const wanted = serverRetryDelayMs(error.message) ?? backoff;
      const jitter = Math.random() * 1_000;
      const delay = Math.min(wanted + jitter, maxDelayMs);

      logger.warn(
        `${label}: ${error.kind}, retry ${attempt + 1}/${retries} in ${Math.round(delay / 1000)}s`,
      );
      await sleep(delay);
    }
  }
}
