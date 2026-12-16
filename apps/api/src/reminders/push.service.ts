import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import webpush from 'web-push';
import { PushSubscription } from './schemas/push-subscription.schema';
import { SubscribeDto } from './dto/push.dto';

/** What a notification shows (the service worker in the app turns this into the real notification). */
export interface PushPayload {
  title: string;
  body: string;
  url: string; // opened when you tap it
  tag?: string; // same tag → replaces the older notification instead of stacking
  token?: string; // signed token for the Done / Snooze buttons
  snoozeLabel?: string;
}

/**
 * 🔔 Web Push (the standard behind Chrome's notifications). We hold a VAPID key pair:
 * the public half is in the app, the private half (Secret Manager) signs every push.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  readonly enabled: boolean;

  constructor(
    config: ConfigService,
    @InjectModel(PushSubscription.name)
    private readonly subs: Model<PushSubscription>,
  ) {
    const pub = config.get<string>('VAPID_PUBLIC_KEY');
    const priv = config.get<string>('VAPID_PRIVATE_KEY');
    this.enabled = !!pub && !!priv;
    if (this.enabled)
      webpush.setVapidDetails(
        config.get<string>('VAPID_SUBJECT') ??
          'https://abhisphere-1289.web.app',
        pub!,
        priv!,
      );
    else this.logger.warn('VAPID keys missing → push notifications are off');
  }

  async subscribe(userId: string, dto: SubscribeDto) {
    // one row per device; a device that changes account moves to the new user
    await this.subs.updateOne(
      { endpoint: dto.endpoint },
      {
        $set: {
          userId,
          p256dh: dto.keys.p256dh,
          auth: dto.keys.auth,
          userAgent: dto.userAgent,
        },
      },
      { upsert: true },
    );
    return { subscribed: true };
  }

  async unsubscribe(userId: string, endpoint: string) {
    await this.subs.deleteOne({ userId, endpoint });
    return { subscribed: false };
  }

  async devices(userId: string) {
    return this.subs.countDocuments({ userId });
  }

  /** send to every device of this user; dead subscriptions (uninstalled, blocked) are removed. Returns how many got it. */
  async sendToUser(userId: string, payload: PushPayload): Promise<number> {
    if (!this.enabled) return 0;
    const list = await this.subs.find({ userId }).lean();
    let sent = 0;
    await Promise.all(
      list.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify(payload),
            { TTL: 6 * 3600, urgency: 'high' },
          );
          sent++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410)
            await this.subs.deleteOne({ _id: s._id });
          else this.logger.warn(`push failed (${code ?? 'network'})`);
        }
      }),
    );
    return sent;
  }
}
