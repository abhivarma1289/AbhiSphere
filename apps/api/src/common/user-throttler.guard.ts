import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Rate limits count PER USER (from the verified login), not per IP address —
 * so one person can't burn the AI quota, and people on the same Wi-Fi don't share a limit.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected getTracker(req: Record<string, unknown>): Promise<string> {
    const user = req.user as { uid?: string } | undefined;
    const ip = typeof req.ip === 'string' ? req.ip : 'anonymous';
    return Promise.resolve(user?.uid ?? ip);
  }
}
