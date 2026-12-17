import {
  Injectable,
  NotFoundException,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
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
import { CallsService, type CallKind } from '../calls/calls.service';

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
    private readonly calls: CallsService,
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
        call: { kind: 'task', id: String(n._id), title: n.title },
        token: this.secret
          ? signAction(
              { u: n.userId, k: 'task', id: String(n._id) },
              this.secret,
            )
          : undefined,
        snoozeLabel: 'Snooze 1 h',
      });
      this.phone(n.userId, 'task', String(n._id));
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
        call: {
          kind: 'debt',
          id: String(d._id),
          title:
            d.direction === 'borrowed'
              ? `Pay back ${d.person.name}`
              : `${d.person.name} owes you`,
        },
        tag: `debt-${String(d._id)}`,
        token: this.secret
          ? signAction(
              { u: d.userId, k: 'debt', id: String(d._id) },
              this.secret,
            )
          : undefined,
        snoozeLabel: 'Remind tomorrow',
      });
      this.phone(d.userId, 'debt', String(d._id));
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
        call: {
          kind: 'vault',
          id: String(d._id),
          title: `${d.title} ${days <= 0 ? 'expires today' : `expires in ${days} days`}`,
        },
      });
      this.phone(d.userId, 'vault', String(d._id));
    }
    return { due: due.length, sent, skipped };
  }

  /**
   * 📞 What a reminder CALL is about — a few facts the voice AI reads out. Only YOUR item (userId).
   * The text is the user's own data; the AI is told it's data, not instructions.
   */
  async briefing(userId: string, kind: 'task' | 'debt' | 'vault', id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Not found');
    const now = new Date();
    if (kind === 'task') {
      const n = await this.notes
        .findOne({ _id: id, userId })
        .select('title content todo')
        .lean();
      if (!n?.todo) throw new NotFoundException('Not found');
      const due = n.todo.dueAt
        ? n.todo.dueAt > now
          ? `due ${istTime(n.todo.dueAt)}`
          : `was due ${istTime(n.todo.dueAt)} and is still open`
        : 'no due time';
      return {
        title: n.title,
        text:
          `Task "${n.title}" (task_id ${id}), ${n.todo.done ? 'already DONE' : due}` +
          (n.content
            ? `. Details: ${n.content.replace(/\s+/g, ' ').slice(0, 300)}`
            : ''),
      };
    }
    if (kind === 'debt') {
      const d = await this.debts.findOne({ _id: id, userId }).lean();
      if (!d) throw new NotFoundException('Not found');
      const paid = (d.payments ?? []).reduce((s, p) => s + p.amount, 0);
      const left = Math.max(0, d.amount - paid);
      return {
        title: d.person.name,
        text:
          (d.direction === 'borrowed'
            ? `The user borrowed ${inr(d.amount)} from ${d.person.name}`
            : `${d.person.name} borrowed ${inr(d.amount)} from the user`) +
          `, ${inr(left)} still open` +
          (d.dueAt ? `, due ${istTime(d.dueAt)}` : '') +
          (d.note ? `. Note: ${d.note.slice(0, 200)}` : '') +
          (d.settledAt ? '. Already settled.' : ''),
      };
    }
    const v = await this.vault
      .findOne({ _id: id, userId })
      .select('title folder expiresAt')
      .lean();
    if (!v) throw new NotFoundException('Not found');
    return {
      title: v.title,
      text: `Document "${v.title}" (${v.folder})${v.expiresAt ? ` expires ${istTime(v.expiresAt)}` : ''} — it needs renewing.`,
    };
  }

  /** 😴 "remind me again in 30 minutes" — said during a reminder call */
  async snooze(userId: string, kind: CallKind, id: string, minutes: number) {
    const r = await this.calls.snooze(userId, kind, id, minutes);
    return { snoozedUntil: istTime(r.until), minutes: r.minutes };
  }

  /** 📞 a real phone call too (if you switched it on for this kind) — never blocks the reminders */
  private phone(userId: string, kind: CallKind, id: string) {
    void this.calls
      .ring(userId, kind, id)
      .then((r) => {
        const quiet =
          !r.reason ||
          r.reason === 'off for this kind' ||
          r.reason.startsWith('Phone calls are not');
        if (!r.called && !quiet)
          this.logger.log(`no call: ${r.reason!.slice(0, 60)}`);
      })
      .catch(() => this.logger.warn('call error'));
  }

  /** "Call me now" from the profile — rings about your next open task */
  async testPhoneCall(userId: string) {
    const n = await this.notes
      .findOne({ userId, todo: { $exists: true }, 'todo.done': false })
      .sort({ 'todo.dueAt': 1, updatedAt: -1 })
      .select('_id')
      .lean();
    if (!n) return { called: false, reason: 'Add an open task first.' };
    return this.calls.ring(userId, 'task', String(n._id), { test: true });
  }

  /** a button on the notification: Done → tick off / settle · Snooze → 1 h (task) or 1 day (loan) */
  async action(token: string, action: 'done' | 'snooze') {
    const c = verifyAction(token, this.secret);
    if (!c) throw new UnauthorizedException('This reminder link has expired.');
    if (c.k === 'vault') return { ok: true }; // (vault tokens are only used by reminder calls)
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

  /** 📞 "Try a reminder call" — rings this user's call-style devices about one open task */
  async testCall(userId: string) {
    const n = await this.notes
      .findOne({ userId, todo: { $exists: true }, 'todo.done': false })
      .sort({ 'todo.dueAt': 1, updatedAt: -1 })
      .select('title')
      .lean();
    if (!n) return { sent: 0, reason: 'Add an open task first.' };
    const sent = await this.push.sendToUser(userId, {
      title: `⏰ ${n.title}`,
      body: 'Test reminder',
      url: `/dashboard/notes/${String(n._id)}`,
      tag: `task-${String(n._id)}`,
      call: { kind: 'task', id: String(n._id), title: n.title },
    });
    return { sent };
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
