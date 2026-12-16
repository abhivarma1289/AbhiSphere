import {
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Note } from '../notes/schemas/note.schema';
import { NotesService } from '../notes/notes.service';
import { Debt } from '../debts/schemas/debt.schema';
import { DebtsService } from '../debts/debts.service';
import { PushService } from './push.service';
import {
  nextDebtRemind,
  nextExpiryRemind,
  nextTaskRemind,
} from './next-remind';
import { VaultDocument } from '../vault/schemas/vault-document.schema';
import { signAction, verifyAction } from './action-token';

const STALE_MS = 30 * 60_000; // a reminder missed by > 30 min (server was down) is skipped, not sent late
const BATCH = 200;

const istTime = (d: Date) =>
  d.toLocaleString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
const inr = (n: number) =>
  `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/**
 * ⏰ Wave 5 — the reminder engine. `tick()` runs every minute (Cloud Scheduler → POST /reminders/tick):
 *   1. find tasks / loans whose `nextRemindAt` has arrived
 *   2. CLAIM each one (atomic update) — two ticks at once can never send the same reminder twice
 *   3. push it to the user's devices, and store the NEXT time (repeat / before / due… from next-remind.ts)
 */
@Injectable()
export class RemindersService implements OnModuleInit {
  private readonly logger = new Logger(RemindersService.name);
  private readonly secret: string;

  constructor(
    config: ConfigService,
    @InjectModel(Note.name) private readonly notes: Model<Note>,
    @InjectModel(Debt.name) private readonly debts: Model<Debt>,
    @InjectModel(VaultDocument.name)
    private readonly vault: Model<VaultDocument>,
    private readonly notesService: NotesService,
    private readonly debtsService: DebtsService,
    private readonly push: PushService,
  ) {
    this.secret = config.get<string>('VAPID_PRIVATE_KEY') ?? '';
  }

  /**
   * 🩹 Catch-up: tasks / loans saved BEFORE reminders existed have no `nextRemindAt` yet → work it out once.
   * Only touches open items that are missing it, so running it on every start is harmless.
   */
  async onModuleInit() {
    const now = new Date();
    let fixed = 0;
    const tasks = await this.notes
      .find({
        'todo.done': false,
        'todo.nextRemindAt': { $exists: false },
        $or: [
          { 'todo.dueAt': { $gt: now } },
          { 'todo.remind': { $exists: true } },
        ],
      })
      .select('todo createdAt')
      .limit(5000)
      .lean();
    for (const n of tasks) {
      const next = nextTaskRemind(
        {
          dueAt: n.todo!.dueAt,
          remind: n.todo!.remind,
          createdAt: (n as { createdAt?: Date }).createdAt,
        },
        now,
      );
      if (next) {
        await this.notes.updateOne(
          { _id: n._id, 'todo.nextRemindAt': { $exists: false } },
          { $set: { 'todo.nextRemindAt': next } },
        );
        fixed++;
      }
    }
    const loans = await this.debts
      .find({
        settledAt: { $exists: false },
        nextRemindAt: { $exists: false },
        dueAt: { $exists: true },
      })
      .limit(5000)
      .lean();
    for (const d of loans) {
      const next = nextDebtRemind({ dueAt: d.dueAt }, now);
      if (next) {
        await this.debts.updateOne(
          { _id: d._id, nextRemindAt: { $exists: false } },
          { $set: { nextRemindAt: next } },
        );
        fixed++;
      }
    }
    if (fixed) this.logger.log(`reminder catch-up: ${fixed} items scheduled`);
  }

  async tick(now = new Date()) {
    const [tasks, loans, docs] = await Promise.all([
      this.tickTasks(now),
      this.tickDebts(now),
      this.tickVault(now),
    ]);
    if (tasks.sent || loans.sent || docs.sent || tasks.skipped || loans.skipped)
      this.logger.log(
        `tick: tasks ${JSON.stringify(tasks)} · loans ${JSON.stringify(loans)} · documents ${JSON.stringify(docs)}`,
      ); // counts only
    return { tasks, loans, docs };
  }

  private async tickTasks(now: Date) {
    const due = await this.notes
      .find({ 'todo.nextRemindAt': { $lte: now }, 'todo.done': false })
      .select('userId title todo createdAt')
      .limit(BATCH)
      .lean();
    let sent = 0;
    let skipped = 0;
    for (const n of due) {
      const todo = n.todo!;
      const at = todo.nextRemindAt!;
      const snooze =
        todo.snoozeUntil && todo.snoozeUntil > now
          ? todo.snoozeUntil
          : undefined;
      const next = nextTaskRemind(
        {
          dueAt: todo.dueAt,
          remind: todo.remind,
          snoozeUntil: snooze,
          createdAt: (n as { createdAt?: Date }).createdAt,
        },
        now,
      );
      // claim: only if nobody else moved it meanwhile
      const claimed = await this.notes.updateOne(
        { _id: n._id, 'todo.nextRemindAt': at },
        {
          $set: {
            'todo.lastRemindedAt': now,
            ...(next ? { 'todo.nextRemindAt': next } : {}),
          },
          $unset: {
            ...(next ? {} : { 'todo.nextRemindAt': 1 }),
            ...(snooze ? {} : { 'todo.snoozeUntil': 1 }),
          },
        },
      );
      if (!claimed.modifiedCount) continue;
      if (now.getTime() - at.getTime() > STALE_MS) {
        skipped++;
        continue;
      }
      const dueText = todo.dueAt
        ? todo.dueAt > now
          ? `Due ${istTime(todo.dueAt)}`
          : `Was due ${istTime(todo.dueAt)} — still open`
        : 'Reminder';
      const repeat = todo.remind?.everyMin ? ' · repeats until done' : '';
      sent += await this.push.sendToUser(n.userId, {
        title: `⏰ ${n.title}`,
        body: `${dueText}${repeat}`,
        url: `/dashboard/notes/${String(n._id)}`,
        tag: `task-${String(n._id)}`,
        token: this.secret
          ? signAction(
              { u: n.userId, k: 'task', id: String(n._id) },
              this.secret,
            )
          : undefined,
        snoozeLabel: 'Snooze 1 h',
      });
    }
    return { due: due.length, sent, skipped };
  }

  private async tickDebts(now: Date) {
    const due = await this.debts
      .find({ nextRemindAt: { $lte: now }, settledAt: { $exists: false } })
      .limit(BATCH)
      .lean();
    let sent = 0;
    let skipped = 0;
    for (const d of due) {
      const at = d.nextRemindAt!;
      const snooze =
        d.snoozeUntil && d.snoozeUntil > now ? d.snoozeUntil : undefined;
      const next = nextDebtRemind({ dueAt: d.dueAt, snoozeUntil: snooze }, now);
      const claimed = await this.debts.updateOne(
        { _id: d._id, nextRemindAt: at },
        {
          ...(next ? { $set: { nextRemindAt: next } } : {}),
          $unset: {
            ...(next ? {} : { nextRemindAt: 1 }),
            ...(snooze ? {} : { snoozeUntil: 1 }),
          },
        },
      );
      if (!claimed.modifiedCount) continue;
      if (now.getTime() - at.getTime() > STALE_MS) {
        skipped++;
        continue;
      }
      const left = Math.max(
        0,
        d.amount - d.payments.reduce((s, p) => s + p.amount, 0),
      );
      const late = d.dueAt && d.dueAt < now;
      const when = d.dueAt
        ? `${late ? 'Was due' : 'Due'} ${istTime(d.dueAt)}`
        : '';
      sent += await this.push.sendToUser(d.userId, {
        title:
          d.direction === 'borrowed'
            ? `💸 Give back ${inr(left)} to ${d.person.name}`
            : `💰 ${d.person.name} owes you ${inr(left)}`,
        body: [when, d.note].filter(Boolean).join(' · '),
        url: '/dashboard/expenses/debts',
        tag: `debt-${String(d._id)}`,
        token: this.secret
          ? signAction(
              { u: d.userId, k: 'debt', id: String(d._id) },
              this.secret,
            )
          : undefined,
        snoozeLabel: 'Remind tomorrow',
      });
    }
    return { due: due.length, sent, skipped };
  }

  /** 🗂️ vault documents: "Passport expires in 30 days" (title only — never the number or the file) */
  private async tickVault(now: Date) {
    const due = await this.vault
      .find({ nextRemindAt: { $lte: now } })
      .select('userId title expiresAt nextRemindAt')
      .limit(BATCH)
      .lean();
    let sent = 0;
    let skipped = 0;
    for (const d of due) {
      const at = d.nextRemindAt!;
      const next = d.expiresAt ? nextExpiryRemind(d.expiresAt, now) : undefined;
      const claimed = await this.vault.updateOne(
        { _id: d._id, nextRemindAt: at },
        next
          ? { $set: { nextRemindAt: next } }
          : { $unset: { nextRemindAt: 1 } },
      );
      if (!claimed.modifiedCount) continue;
      if (now.getTime() - at.getTime() > STALE_MS) {
        skipped++;
        continue;
      }
      const days = d.expiresAt
        ? Math.round((d.expiresAt.getTime() - now.getTime()) / 86_400_000)
        : 0;
      sent += await this.push.sendToUser(d.userId, {
        title: `🗂️ ${d.title} ${days <= 0 ? 'expires today' : `expires in ${days} day${days === 1 ? '' : 's'}`}`,
        body: d.expiresAt
          ? `Expiry: ${istTime(d.expiresAt)} — time to renew`
          : 'Check your document',
        url: `/dashboard/vault/${String(d._id)}`,
        tag: `vault-${String(d._id)}`,
      });
    }
    return { due: due.length, sent, skipped };
  }

  /** a button on the notification: Done → tick off / settle · Snooze → 1 h (task) or 1 day (loan) */
  async action(token: string, action: 'done' | 'snooze') {
    const c = verifyAction(token, this.secret);
    if (!c) throw new UnauthorizedException('This reminder link has expired.');
    if (c.k === 'task') {
      if (action === 'done')
        await this.notesService.update(c.u, c.id, { todo: { done: true } });
      else {
        const until = new Date(Date.now() + 60 * 60_000);
        await this.notes.updateOne(
          { _id: c.id, userId: c.u, 'todo.done': false },
          { $set: { 'todo.snoozeUntil': until, 'todo.nextRemindAt': until } },
        );
      }
    } else if (action === 'done') await this.debtsService.settle(c.u, c.id);
    else {
      const until = new Date(Date.now() + 24 * 60 * 60_000);
      await this.debts.updateOne(
        { _id: c.id, userId: c.u, settledAt: { $exists: false } },
        { $set: { snoozeUntil: until, nextRemindAt: until } },
      );
    }
    return { ok: true };
  }

  /** "Send a test notification" from the profile page */
  test(userId: string) {
    return this.push.sendToUser(userId, {
      title: '🔔 Notifications are on',
      body: 'This is how your AuraOrbit reminders will look.',
      url: '/dashboard',
      tag: 'test',
    });
  }
}
