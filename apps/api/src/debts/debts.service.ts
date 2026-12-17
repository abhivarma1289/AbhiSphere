import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'crypto';
import { Model, type FilterQuery } from 'mongoose';
import { Debt } from './schemas/debt.schema';
import {
  CreateDebtDto,
  DebtPaymentDto,
  ListDebtsQueryDto,
  SplitBillDto,
  UpdateDebtDto,
} from './dto/debt.dto';
import { ExpensesService } from '../expenses/expenses.service';
import { roundMoney } from '../expenses/categories';
import { nextDebtRemind } from '../reminders/next-remind';
import { anchorRegex, hasAll, queryWords } from '../common/text-search';

/** a debt as the app sees it: + how much is paid back and what's left */
type Lean = Debt & { _id: unknown; createdAt?: Date; updatedAt?: Date };
const withBalance = (d: Lean) => {
  const paid = roundMoney(d.payments.reduce((n, p) => n + p.amount, 0));
  return { ...d, paid, remaining: roundMoney(Math.max(0, d.amount - paid)) };
};
export type DebtView = ReturnType<typeof withBalance>;

/** "jagadesh k" and "Jagadesh K" are the same person */
const personKey = (name: string) =>
  name.trim().toLowerCase().replace(/\s+/g, ' ');
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class DebtsService {
  constructor(
    @InjectModel(Debt.name) private readonly model: Model<Debt>,
    private readonly expenses: ExpensesService,
  ) {}

  async create(userId: string, dto: CreateDebtDto, splitId?: string) {
    // Copy ONLY allowed fields — never spread client input into a DB write.
    const dueAt = dto.dueAt ? new Date(dto.dueAt) : undefined;
    const doc = await this.model.create({
      userId,
      nextRemindAt: dueAt ? nextDebtRemind({ dueAt }, new Date()) : undefined,
      direction: dto.direction,
      person: {
        name: dto.person.name.trim(),
        phone: dto.person.phone?.trim() || undefined,
      },
      amount: roundMoney(dto.amount),
      date: dto.date ? new Date(dto.date) : new Date(),
      dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
      note: dto.note?.trim() ?? '',
      ...(splitId ? { splitId } : {}),
    });
    return withBalance(doc.toObject());
  }

  async findAll(userId: string, q: ListDebtsQueryDto = {}) {
    const filter: FilterQuery<Debt> = { userId };
    const status = q.status ?? 'open';
    if (status === 'open') filter.settledAt = { $exists: false };
    if (status === 'settled') filter.settledAt = { $exists: true };
    if (q.person)
      filter['person.name'] = new RegExp(`^${escape(q.person.trim())}`, 'i');
    const items = await this.model
      .find(filter)
      .sort({ settledAt: 1, dueAt: 1, date: -1 })
      .limit(500)
      .lean();
    return items.map(withBalance);
  }

  /** 🔎 by person or note — open and settled */
  async search(userId: string, q: string, limit = 20) {
    const words = queryWords(q);
    if (!words.length) return [];
    const re = anchorRegex(words);
    const items = await this.model
      .find({ userId, $or: [{ 'person.name': re }, { note: re }] })
      .sort({ settledAt: 1, date: -1 })
      .limit(200)
      .lean();
    return items
      .filter((d) => hasAll(`${d.person.name} ${d.note}`, words))
      .slice(0, limit)
      .map(withBalance);
  }

  /** 📊 I owe · owed to me · per person (net) — open debts only */
  async summary(userId: string) {
    const open = await this.findAll(userId, { status: 'open' });
    let iOwe = 0;
    let owedToMe = 0;
    let overdue = 0;
    const now = Date.now();
    const people = new Map<
      string,
      {
        name: string;
        phone?: string;
        iOwe: number;
        owesMe: number;
        count: number;
      }
    >();
    for (const d of open) {
      if (d.direction === 'borrowed') iOwe += d.remaining;
      else owedToMe += d.remaining;
      if (d.dueAt && new Date(d.dueAt).getTime() < now) overdue++;
      const k = personKey(d.person.name);
      const p = people.get(k) ?? {
        name: d.person.name,
        phone: d.person.phone,
        iOwe: 0,
        owesMe: 0,
        count: 0,
      };
      if (d.direction === 'borrowed') p.iOwe = roundMoney(p.iOwe + d.remaining);
      else p.owesMe = roundMoney(p.owesMe + d.remaining);
      p.count++;
      p.phone ??= d.person.phone;
      if (/^[A-Z]/.test(d.person.name) && !/^[A-Z]/.test(p.name))
        p.name = d.person.name; // show the nicer spelling
      people.set(k, p);
    }
    return {
      iOwe: roundMoney(iOwe),
      owedToMe: roundMoney(owedToMe),
      overdue,
      people: [...people.values()]
        .map((p) => ({ ...p, net: roundMoney(p.owesMe - p.iOwe) })) // + = they owe me
        .sort((a, b) => Math.abs(b.net) - Math.abs(a.net)),
    };
  }

  private async mine(userId: string, id: string) {
    const doc = await this.model.findOne({ _id: id, userId });
    if (!doc) throw new NotFoundException('Not found');
    return doc;
  }

  /** after any change: settled exactly when fully paid back */
  private async refreshSettled(doc: Awaited<ReturnType<DebtsService['mine']>>) {
    const paid = doc.payments.reduce((n, p) => n + p.amount, 0);
    if (paid + 0.005 >= doc.amount) doc.settledAt ??= new Date();
    else doc.settledAt = undefined;
    // ⏰ settled → no more reminders; otherwise the next one from the return date
    doc.nextRemindAt = doc.settledAt
      ? undefined
      : nextDebtRemind(
          { dueAt: doc.dueAt, snoozeUntil: doc.snoozeUntil },
          new Date(),
        );
    await doc.save();
    return withBalance(doc.toObject());
  }

  async update(userId: string, id: string, dto: UpdateDebtDto) {
    const doc = await this.mine(userId, id);
    if (dto.direction !== undefined) doc.direction = dto.direction;
    if (dto.person !== undefined)
      doc.person = {
        name: dto.person.name.trim(),
        phone: dto.person.phone?.trim() || undefined,
      };
    if (dto.amount !== undefined) doc.amount = roundMoney(dto.amount);
    if (dto.date !== undefined) doc.date = new Date(dto.date);
    if (dto.dueAt !== undefined)
      doc.dueAt = dto.dueAt ? new Date(dto.dueAt) : undefined;
    if (dto.note !== undefined) doc.note = dto.note.trim();
    return this.refreshSettled(doc);
  }

  /** 💵 a repayment (part or all). More than what's left → refused. */
  async addPayment(userId: string, id: string, dto: DebtPaymentDto) {
    const doc = await this.mine(userId, id);
    const left = doc.amount - doc.payments.reduce((n, p) => n + p.amount, 0);
    if (dto.amount > left + 0.005)
      throw new BadRequestException(
        `Only ${roundMoney(left)} is left on this.`,
      );
    doc.payments.push({
      amount: roundMoney(dto.amount),
      date: dto.date ? new Date(dto.date) : new Date(),
      note: dto.note?.trim() ?? '',
    } as never);
    return this.refreshSettled(doc);
  }

  async removePayment(userId: string, id: string, paymentId: string) {
    const doc = await this.mine(userId, id);
    const before = doc.payments.length;
    doc.payments = doc.payments.filter(
      (p) => String(p._id) !== String(paymentId),
    ) as never;
    if (doc.payments.length === before)
      throw new NotFoundException('Payment not found');
    return this.refreshSettled(doc);
  }

  /** ✅ fully paid back → one payment for whatever is left */
  async settle(userId: string, id: string) {
    const doc = await this.mine(userId, id);
    const left = roundMoney(
      doc.amount - doc.payments.reduce((n, p) => n + p.amount, 0),
    );
    if (left > 0)
      doc.payments.push({
        amount: left,
        date: new Date(),
        note: 'Settled',
      } as never);
    return this.refreshSettled(doc);
  }

  async remove(userId: string, id: string) {
    const res = await this.model.deleteOne({ _id: id, userId });
    if (!res.deletedCount) throw new NotFoundException('Not found');
    return { deleted: true };
  }

  /**
   * 🍽️ Split a bill I paid: total ÷ (friends + me) → each friend owes me a share ("lent"),
   * and my own share can go into Expenses. Paise left over by rounding go to my share.
   */
  async split(userId: string, dto: SplitBillDto) {
    const includeMe = dto.includeMe ?? true;
    const heads = dto.people.length + (includeMe ? 1 : 0);
    const share = Math.floor((dto.total / heads) * 100) / 100;
    const myShare = includeMe
      ? roundMoney(dto.total - share * dto.people.length)
      : 0;
    const splitId = randomBytes(8).toString('hex');
    const note = dto.note?.trim() || 'Bill split';
    const debts: DebtView[] = [];
    for (const person of dto.people)
      debts.push(
        await this.create(
          userId,
          {
            direction: 'lent',
            person,
            amount: share,
            date: dto.date,
            dueAt: dto.dueAt,
            note: `${note} (split ${heads} ways)`,
          },
          splitId,
        ),
      );
    let expense: unknown;
    if (includeMe && (dto.logMyShare ?? true) && myShare > 0)
      expense = await this.expenses.create(userId, {
        amount: myShare,
        category: dto.category || 'Food',
        note: `${note} — my share`,
        date: dto.date,
      });
    return { splitId, share, myShare, debts, expense };
  }
}
