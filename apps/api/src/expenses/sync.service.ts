import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes } from 'crypto';
import { Model } from 'mongoose';
import {
  Expense,
  ExpenseRule,
  ExpenseSettings,
} from './schemas/expense.schema';
import { SyncAlertsDto } from './dto/sync.dto';
import { parseAlert } from './alert-parser';
import { ruleKey } from './categories';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const SAME_SPEND_MS = 15 * 60_000;
const IST_MS = 330 * 60_000; // India day boundaries // you typed it in yourself a few minutes ago → same spend, not a new one

/**
 * 🔄 Auto-sync (N14 steps 2 + 3): bank alerts from Gmail (an Apps Script in YOUR Gmail) or SMS
 * (MacroDroid on Android) → expenses, automatically.
 *   - the sender proves who it is with a personal sync key (we keep only its fingerprint)
 *   - alerts are read with patterns (alert-parser.ts) — never sent to an AI
 *   - the alert text is NOT stored; only the resulting entry + a fingerprint so it's never added twice
 */
@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    @InjectModel(Expense.name) private readonly expenses: Model<Expense>,
    @InjectModel(ExpenseRule.name) private readonly rules: Model<ExpenseRule>,
    @InjectModel(ExpenseSettings.name)
    private readonly settings: Model<ExpenseSettings>,
  ) {}

  /** 🔑 a new key (shown ONCE). Making a new one switches the old one off. */
  async createKey(userId: string) {
    const key = `ao_sync_${randomBytes(24).toString('base64url')}`;
    await this.settings.updateOne(
      { userId },
      { $set: { syncKeyHash: sha(key) } },
      { upsert: true },
    );
    return { key };
  }

  async revokeKey(userId: string) {
    await this.settings.updateOne({ userId }, { $unset: { syncKeyHash: 1 } });
    return { connected: false };
  }

  async status(userId: string) {
    const s = await this.settings
      .findOne({ userId })
      .select('syncKeyHash lastSyncAt lastSyncAdded')
      .lean();
    return {
      connected: !!s?.syncKeyHash,
      lastSyncAt: s?.lastSyncAt ?? null,
      lastSyncAdded: s?.lastSyncAdded ?? 0,
    };
  }

  async ingest(key: string | undefined, dto: SyncAlertsDto) {
    const settings = key?.startsWith('ao_sync_')
      ? await this.settings.findOne({ syncKeyHash: sha(key) }).lean()
      : null;
    if (!settings)
      throw new UnauthorizedException(
        'Unknown sync key — make a new one in the app.',
      );
    const userId = settings.userId;
    const source = dto.source ?? 'gmail';
    let added = 0;
    let duplicates = 0;
    let ignored = 0;
    // 🔍 shown in YOUR script's log so you can see why an email didn't become an expense (long numbers hidden)
    const skipped: { subject: string; reason: string }[] = [];
    const label = (m: { subject?: string; body: string }) =>
      (m.subject || m.body)
        .replace(/\s+/g, ' ')
        .replace(/\d{5,}/g, '•••')
        .slice(0, 90);

    for (const m of dto.messages) {
      const receivedAt = m.date ? new Date(m.date) : new Date();
      const text = [m.subject, m.body].filter(Boolean).join(' . ');
      const ref = sha(
        `${userId}|${source}|${m.id ?? `${m.from ?? ''}|${receivedAt.toISOString()}|${m.body}`}`,
      );
      if (await this.expenses.exists({ userId, sourceRef: ref })) {
        duplicates++;
        continue;
      }
      const tx = parseAlert({ text, from: m.from, receivedAt });
      if (!tx) {
        ignored++; // OTP, offer, reminder… — nothing kept
        if (skipped.length < 20)
          skipped.push({
            subject: label(m),
            reason: /\b(otp|offer|due|declined|failed|cashback|apply)\b/i.test(
              text,
            )
              ? 'not a transaction (OTP / offer / reminder / declined)'
              : /\b(debited|credited|spent|sent|paid|withdrawn)\b/i.test(
                    text,
                  ) &&
                  /(rs\.?|inr|₹)\s*[\d,]+/i.test(text) &&
                  !/statement/i.test(text)
                ? 'looks like a payment but could not be read — send this format to the developer'
                : 'no payment in this email (statement / notice / ad)',
          });
        continue;
      }
      // typed in by hand a few minutes ago? then it's the same spend
      // already there? typed in a few minutes ago, OR imported from a statement that day (statements have no time)
      const dayStart = new Date(
        Math.floor((tx.date.getTime() + IST_MS) / 86_400_000) * 86_400_000 -
          IST_MS,
      );
      const near = await this.expenses.exists({
        userId,
        amount: tx.amount,
        type: tx.type,
        $or: [
          {
            date: {
              $gte: new Date(tx.date.getTime() - SAME_SPEND_MS),
              $lte: new Date(tx.date.getTime() + SAME_SPEND_MS),
            },
          },
          {
            source: 'import',
            date: {
              $gte: dayStart,
              $lt: new Date(dayStart.getTime() + 86_400_000),
            },
          },
        ],
      });
      if (near) {
        duplicates++;
        if (skipped.length < 20)
          skipped.push({
            subject: label(m),
            reason:
              'already in Expenses (same amount within 15 min, or from a statement that day)',
          });
        continue;
      }
      // 🧠 your own category for this shop wins
      const k = ruleKey(tx.type, tx.merchant);
      const learned = k
        ? await this.rules.findOne({ userId, key: k }).lean()
        : null;
      try {
        await this.expenses.create({
          userId,
          type: tx.type,
          amount: tx.amount,
          category: learned?.category ?? tx.category,
          merchant: tx.merchant || undefined,
          account: tx.account,
          note: tx.description, // the payment line (long numbers hidden) — who / where / ref
          date: tx.date,
          noTime: tx.noTime,
          currency: 'INR',
          source: 'sync',
          sourceRef: ref,
        });
        added++;
      } catch (e) {
        if ((e as { code?: number }).code === 11000)
          duplicates++; // sent twice at the same moment
        else throw e;
      }
    }

    await this.settings.updateOne(
      { userId },
      { $set: { lastSyncAt: new Date(), lastSyncAdded: added } },
    );
    this.logger.log(
      `sync (${source}): ${dto.messages.length} in · ${added} added · ${duplicates} dup · ${ignored} ignored`,
    ); // counts only
    return {
      received: dto.messages.length,
      added,
      duplicates,
      ignored,
      skipped,
    };
  }
}
