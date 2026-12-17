import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Note } from '../notes/schemas/note.schema';
import { Debt } from '../debts/schemas/debt.schema';
import { VaultDocument } from '../vault/schemas/vault-document.schema';
import { NotesService } from '../notes/notes.service';
import { DebtsService } from '../debts/debts.service';
import { signAction, verifyAction } from '../reminders/action-token';
import { CallSettings } from './schemas/call-settings.schema';
import { CallSettingsDto } from './dto/call-settings.dto';
import {
  gather,
  placeCall,
  readReply,
  say,
  twiml,
  type TwilioConfig,
} from './twilio';

export type CallKind = 'task' | 'debt' | 'vault';
const IST = 330 * 60_000;
const MAX_CALLS_PER_DAY = 15; // 🛡️ cost guard
const SAME_ITEM_GAP_MS = 60 * 60_000; // the same reminder rings at most once an hour
const istHour = (t = Date.now()) => new Date(t + IST).getUTCHours();
const istDay = (t = Date.now()) => new Date(t + IST).toISOString().slice(0, 10);

/**
 * 📞 Phone-call reminders (Wave 6, step 1): at reminder time Twilio rings YOUR mobile, a voice reads the
 * reminder, and you answer "done" or "snooze 30 minutes" — the app updates.
 *   🔒 Twilio's webhooks are checked with Twilio's signature AND carry our own signed 2-hour token
 *      (this user · this item) — nobody else can mark your things done.
 *   🛡️ Only 7 AM – 10 PM (India), max 15 calls a day, the same reminder at most once an hour.
 */
@Injectable()
export class CallsService {
  private readonly logger = new Logger(CallsService.name);
  private readonly twilio: TwilioConfig | null;
  private readonly publicUrl: string;
  private readonly voice: string;

  constructor(
    config: ConfigService,
    @InjectModel(CallSettings.name)
    private readonly settings: Model<CallSettings>,
    @InjectModel(Note.name) private readonly notes: Model<Note>,
    @InjectModel(Debt.name) private readonly debts: Model<Debt>,
    @InjectModel(VaultDocument.name)
    private readonly vault: Model<VaultDocument>,
    private readonly notesService: NotesService,
    private readonly debtsService: DebtsService,
  ) {
    const sid = config.get<string>('TWILIO_ACCOUNT_SID');
    const token = config.get<string>('TWILIO_AUTH_TOKEN');
    const from = config.get<string>('TWILIO_FROM');
    this.twilio = sid && token && from ? { sid, token, from } : null;
    this.publicUrl = (config.get<string>('PUBLIC_API_URL') ?? '').replace(
      /\/$/,
      '',
    );
    this.voice = config.get<string>('TWILIO_VOICE') ?? 'Polly.Kajal-Neural';
  }

  get configured() {
    return !!this.twilio && !!this.publicUrl;
  }

  get authToken() {
    return this.twilio?.token ?? '';
  }

  /** the full URL Twilio called (what its signature covers) */
  fullUrl(originalUrl: string) {
    return `${this.publicUrl}${originalUrl}`;
  }

  private get secret() {
    return `calls:${this.twilio?.token ?? ''}`;
  }

  // ── ⚙️ settings ──

  async getSettings(userId: string) {
    const s = await this.settings.findOne({ userId }).lean();
    return {
      configured: this.configured,
      phone: s?.phone ?? '',
      tasks: !!s?.tasks,
      debts: !!s?.debts,
      vault: !!s?.vault,
      callsToday: s?.dayKey === istDay() ? s.callsToday : 0,
      maxPerDay: MAX_CALLS_PER_DAY,
    };
  }

  async saveSettings(
    userId: string,
    name: string | undefined,
    dto: CallSettingsDto,
  ) {
    const set: Record<string, unknown> = {};
    if (dto.phone !== undefined) set.phone = dto.phone || undefined;
    for (const k of ['tasks', 'debts', 'vault'] as const)
      if (dto[k] !== undefined) set[k] = dto[k];
    if (name) set.name = name.slice(0, 30);
    await this.settings.updateOne({ userId }, { $set: set }, { upsert: true });
    return this.getSettings(userId);
  }

  // ── 📞 ring ──

  /**
   * Called by the reminder engine (and "Test call"). Returns why it didn't call, if it didn't.
   * The URL Twilio gets carries ONLY a signed token — what to say is looked up when you answer
   * (so reminder text never lands in request logs).
   */
  async ring(
    userId: string,
    kind: CallKind,
    id: string,
    opts: { test?: boolean } = {},
  ): Promise<{ called: boolean; reason?: string }> {
    if (!this.twilio || !this.publicUrl)
      return { called: false, reason: 'Phone calls are not set up yet.' };
    const s = await this.settings.findOne({ userId }).lean();
    if (!s?.phone)
      return { called: false, reason: 'Add your phone number first.' };
    if (
      !opts.test &&
      !s[kind === 'task' ? 'tasks' : kind === 'debt' ? 'debts' : 'vault']
    )
      return { called: false, reason: 'off for this kind' };
    const h = istHour();
    if (h < 7 || h >= 22)
      return { called: false, reason: 'No calls between 10 PM and 7 AM.' };
    const today = istDay();
    const itemKey = `${kind}:${id}`;
    const last = (
      s.lastByItem as unknown as Record<string, Date> | undefined
    )?.[itemKey]; // (lean → plain object)
    if (
      !opts.test &&
      last &&
      Date.now() - new Date(last).getTime() < SAME_ITEM_GAP_MS
    )
      return {
        called: false,
        reason: 'called about this less than an hour ago',
      };
    // 🛡️ claim one of today's calls atomically
    const claimed = await this.settings.updateOne(
      s.dayKey === today
        ? { userId, dayKey: today, callsToday: { $lt: MAX_CALLS_PER_DAY } }
        : { userId },
      s.dayKey === today
        ? {
            $inc: { callsToday: 1 },
            $set: { [`lastByItem.${itemKey}`]: new Date() },
          }
        : {
            $set: {
              dayKey: today,
              callsToday: 1,
              [`lastByItem.${itemKey}`]: new Date(),
            },
          },
    );
    if (!claimed.modifiedCount)
      return {
        called: false,
        reason: `Daily limit reached (${MAX_CALLS_PER_DAY} calls).`,
      };

    const token = signAction(
      { u: userId, k: kind, id },
      this.secret,
      2 * 3_600_000,
    );
    // the first words go IN the call request (trial accounts can't point a call at our URL);
    // your answer ("done" / "snooze") comes back to /calls/twilio/gather
    const r = await placeCall(this.twilio, s.phone, {
      twiml: await this.answer(token),
    });
    if (r.ok) {
      this.logger.log(`call placed (${kind})`); // never the number or the text
      return { called: true };
    }
    this.logger.warn(
      `call failed (twilio ${r.code ?? '?'}): ${r.message.replace(/\+?\d[\d\s-]{5,}\d/g, '•••').slice(0, 200)}`,
    ); // numbers hidden
    return { called: false, reason: `Twilio: ${r.message}` };
  }

  // ── ☎️ during the call (Twilio webhooks) ──

  private claims(token: string) {
    const c = verifyAction(token, this.secret);
    return c && (c.k === 'task' || c.k === 'debt' || c.k === 'vault')
      ? c
      : null;
  }

  /** 🗣️ the reminder in one spoken sentence (YOUR item only) */
  private async describe(c: { u: string; k: CallKind; id: string }) {
    const when = (d: Date) =>
      d.toLocaleString('en-IN', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      });
    const rupees = (n: number) =>
      `${Math.round(n).toLocaleString('en-IN')} rupees`;
    const now = new Date();
    if (c.k === 'task') {
      const n = await this.notes
        .findOne({ _id: c.id, userId: c.u })
        .select('title todo')
        .lean();
      if (!n?.todo) return null;
      const due = n.todo.dueAt;
      return `${n.title}${due ? (due > now ? `, due ${when(due)}` : `. It was due ${when(due)} and is still open`) : ''}`;
    }
    if (c.k === 'debt') {
      const d = await this.debts.findOne({ _id: c.id, userId: c.u }).lean();
      if (!d) return null;
      const left = Math.max(
        0,
        d.amount - (d.payments ?? []).reduce((t, p) => t + p.amount, 0),
      );
      const due = d.dueAt ? `, due ${when(d.dueAt)}` : '';
      return d.direction === 'borrowed'
        ? `Pay back ${rupees(left)} to ${d.person.name}${due}`
        : `${d.person.name} still owes you ${rupees(left)}${due}`;
    }
    const v = await this.vault
      .findOne({ _id: c.id, userId: c.u })
      .select('title expiresAt')
      .lean();
    if (!v) return null;
    return `Your ${v.title} expires ${v.expiresAt ? `on ${when(v.expiresAt)}` : 'soon'}. Time to renew it`;
  }

  /** answered → say the reminder, then listen */
  async answer(token: string) {
    const c = this.claims(token);
    if (!c)
      return twiml(say('Sorry, this reminder has expired. Bye!', this.voice));
    const text = await this.describe(c);
    if (!text) return twiml(say('This reminder was removed. Bye!', this.voice));
    const s = await this.settings
      .findOne({ userId: c.u })
      .select('name')
      .lean();
    const line = `${s?.name ? `Hi ${s.name}` : 'Hi'}, this is Aura with a reminder. ${text}.`;
    const next = `${this.publicUrl}/calls/twilio/gather?${new URLSearchParams({ t: token, n: '1' })}`;
    const ask = 'Say done, or snooze, or for example, remind me in 30 minutes.';
    return twiml(
      gather(next, `${line} ${ask}`, this.voice) +
        say(
          "I didn't hear anything, so I'll leave it as it is. Bye!",
          this.voice,
        ),
    );
  }

  /** what you said → done / snooze / ask once more */
  async reply(token: string, attempt: number, said: string) {
    const c = this.claims(token);
    if (!c)
      return twiml(say('Sorry, this reminder has expired. Bye!', this.voice));
    const r = readReply(said ?? '');
    try {
      if (r.kind === 'done') {
        if (c.k === 'task')
          await this.notesService.update(c.u, c.id, { todo: { done: true } });
        else if (c.k === 'debt') await this.debtsService.settle(c.u, c.id);
        this.logger.log(`call → done (${c.k})`);
        return twiml(
          say(
            c.k === 'vault'
              ? "Okay, I'll remind you again closer to the date. Bye!"
              : c.k === 'debt'
                ? 'Done, I marked it as settled in AuraOrbit. Bye!'
                : 'Great, I marked it as done. Bye!',
            this.voice,
          ),
        );
      }
      if (r.kind === 'snooze') {
        await this.snooze(c.u, c.k, c.id, r.minutes);
        this.logger.log(`call → snooze ${r.minutes} min (${c.k})`);
        const when =
          r.minutes >= 1440
            ? 'tomorrow'
            : r.minutes >= 60
              ? `in ${Math.round(r.minutes / 60)} hour${r.minutes >= 120 ? 's' : ''}`
              : `in ${r.minutes} minutes`;
        return twiml(
          say(`Okay, I'll remind you again ${when}. Bye!`, this.voice),
        );
      }
    } catch {
      return twiml(
        say(
          "Sorry, I couldn't update it. Please check the app. Bye!",
          this.voice,
        ),
      );
    }
    if (attempt >= 2)
      return twiml(
        say(
          "Sorry, I didn't get that. I'll leave it as it is. Bye!",
          this.voice,
        ),
      );
    const next = `${this.publicUrl}/calls/twilio/gather?${new URLSearchParams({ t: token, n: String(attempt + 1) })}`;
    return twiml(
      gather(next, 'Sorry, I missed that. Say done, or snooze.', this.voice) +
        say("I'll leave it as it is. Bye!", this.voice),
    );
  }

  /** 😴 snooze a reminder (also used by live voice reminder calls) */
  async snooze(userId: string, kind: CallKind, id: string, minutes: number) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Not found');
    const min = Math.max(5, Math.min(7 * 24 * 60, Math.round(minutes || 60)));
    const until = new Date(Date.now() + min * 60_000);
    const r =
      kind === 'task'
        ? await this.notes.updateOne(
            { _id: id, userId, 'todo.done': false },
            { $set: { 'todo.snoozeUntil': until, 'todo.nextRemindAt': until } },
          )
        : kind === 'debt'
          ? await this.debts.updateOne(
              { _id: id, userId, settledAt: { $exists: false } },
              { $set: { snoozeUntil: until, nextRemindAt: until } },
            )
          : await this.vault.updateOne(
              { _id: id, userId },
              { $set: { nextRemindAt: until } },
            );
    if (!r.matchedCount) throw new NotFoundException('Not found');
    return { until, minutes: min };
  }
}
