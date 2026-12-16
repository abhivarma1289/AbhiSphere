import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, type FilterQuery } from 'mongoose';
import {
  Expense,
  ExpenseRule,
  ExpenseSettings,
} from './schemas/expense.schema';
import { UpdateExpenseSettingsDto } from './dto/expense-settings.dto';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';
import {
  ExpenseRangeQueryDto,
  ListExpensesQueryDto,
  TrendQueryDto,
} from './dto/list-expenses-query.dto';
import { TRANSFER, cleanCategory, roundMoney, ruleKey } from './categories';
import { anchorRegex, hasAll, queryWords } from '../common/text-search';

export interface ExpenseSummary {
  credit: number; // money in
  debit: number; // money out
  savings: number; // credit − debit
  count: number;
  /** spending per category, biggest first (debits only) */
  byCategory: { category: string; total: number; count: number }[];
  /** money in / out per bank / card ("" = entries without an account) */
  byAccount: {
    account: string;
    debit: number;
    credit: number;
    count: number;
  }[];
}

@Injectable()
export class ExpensesService {
  constructor(
    @InjectModel(Expense.name) private readonly model: Model<Expense>,
    @InjectModel(ExpenseRule.name) private readonly rules: Model<ExpenseRule>,
    @InjectModel(ExpenseSettings.name)
    private readonly settingsModel: Model<ExpenseSettings>,
  ) {}

  create(
    userId: string,
    dto: CreateExpenseDto,
    source: 'manual' | 'chat' = 'manual',
  ) {
    // Copy ONLY allowed fields — never spread client input into a DB write.
    return this.model.create({
      userId,
      amount: roundMoney(dto.amount),
      type: dto.type ?? 'debit',
      category: cleanCategory(dto.category),
      note: dto.note?.trim() ?? '',
      date: dto.date ? new Date(dto.date) : new Date(),
      currency: dto.currency ?? 'INR',
      merchant: dto.merchant?.trim() || undefined,
      account: dto.account?.trim() || undefined,
      noTime: dto.noTime ?? false,
      source,
    });
  }

  /** 🔒 always MY entries + the optional time range */
  private where(userId: string, q: ExpenseRangeQueryDto) {
    const filter: FilterQuery<Expense> = { userId };
    if (q.from || q.to)
      filter.date = {
        ...(q.from ? { $gte: new Date(q.from) } : {}),
        ...(q.to ? { $lt: new Date(q.to) } : {}),
      };
    if (q.account !== undefined)
      filter.account = q.account ? q.account : { $in: [null, ''] };
    return filter;
  }

  async findAll(userId: string, q: ListExpensesQueryDto) {
    const filter = this.where(userId, q);
    if (q.type) filter.type = q.type;
    if (q.category) filter.category = cleanCategory(q.category);
    const page = q.page ?? 1;
    const limit = q.limit ?? 200;
    const [items, total] = await Promise.all([
      this.model
        .find(filter)
        .sort(
          q.sort === 'highest'
            ? { amount: -1, date: -1 }
            : { date: -1, createdAt: -1 },
        )
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.model.countDocuments(filter),
    ]);
    return { items, page, limit, total };
  }

  /** 📊 month totals: in · out · saved · spending by category (one DB round-trip) */
  async summary(
    userId: string,
    q: ExpenseRangeQueryDto,
  ): Promise<ExpenseSummary> {
    const [r] = await this.model.aggregate<{
      totals: { _id: 'debit' | 'credit'; total: number; count: number }[];
      cats: { _id: string; total: number; count: number }[];
      accounts: {
        _id: { account: string | null; type: 'debit' | 'credit' };
        total: number;
        count: number;
      }[];
    }>([
      { $match: this.where(userId, q) },
      {
        $facet: {
          totals: [
            { $match: { category: { $ne: TRANSFER } } }, // own-account moves aren't spending / income
            {
              $group: {
                _id: '$type',
                total: { $sum: '$amount' },
                count: { $sum: 1 },
              },
            },
          ],
          cats: [
            { $match: { type: 'debit', category: { $ne: TRANSFER } } },
            {
              $group: {
                _id: '$category',
                total: { $sum: '$amount' },
                count: { $sum: 1 },
              },
            },
            { $sort: { total: -1 } },
          ],
          accounts: [
            { $match: { category: { $ne: TRANSFER } } },
            {
              $group: {
                _id: { account: '$account', type: '$type' },
                total: { $sum: '$amount' },
                count: { $sum: 1 },
              },
            },
          ],
        },
      },
    ]);
    const credit = roundMoney(
      r?.totals.find((t) => t._id === 'credit')?.total ?? 0,
    );
    const debit = roundMoney(
      r?.totals.find((t) => t._id === 'debit')?.total ?? 0,
    );
    return {
      credit,
      debit,
      savings: roundMoney(credit - debit),
      count: (r?.totals ?? []).reduce((n, t) => n + t.count, 0),
      byCategory: (r?.cats ?? []).map((c) => ({
        category: c._id,
        total: roundMoney(c.total),
        count: c.count,
      })),
      byAccount: this.perAccount(r?.accounts ?? []),
    };
  }

  private perAccount(
    rows: {
      _id: { account: string | null; type: 'debit' | 'credit' };
      total: number;
      count: number;
    }[],
  ) {
    const map = new Map<
      string,
      { account: string; debit: number; credit: number; count: number }
    >();
    for (const r of rows) {
      const account = r._id.account ?? '';
      const a = map.get(account) ?? { account, debit: 0, credit: 0, count: 0 };
      a[r._id.type] = roundMoney(a[r._id.type] + r.total);
      a.count += r.count;
      map.set(account, a);
    }
    return [...map.values()].sort((a, b) => b.debit - a.debit);
  }

  /** 📈 money in / out per MONTH (months counted in the user's timezone). Transfers left out. */
  async trend(userId: string, q: TrendQueryDto) {
    const rows = await this.model.aggregate<{
      _id: { month: string; type: 'debit' | 'credit' };
      total: number;
    }>([
      { $match: { ...this.where(userId, q), category: { $ne: TRANSFER } } },
      {
        $group: {
          _id: {
            month: {
              $dateToString: {
                format: '%Y-%m',
                date: '$date',
                timezone: q.tz ?? '+05:30',
              },
            },
            type: '$type',
          },
          total: { $sum: '$amount' },
        },
      },
    ]);
    const months = new Map<
      string,
      { month: string; debit: number; credit: number }
    >();
    for (const r of rows) {
      const m = months.get(r._id.month) ?? {
        month: r._id.month,
        debit: 0,
        credit: 0,
      };
      m[r._id.type] = roundMoney(r.total);
      months.set(r._id.month, m);
    }
    return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
  }

  /** ⚙️ my custom categories + bank accounts (+ accounts already used on entries) */
  async settings(userId: string) {
    const [doc, used] = await Promise.all([
      this.settingsModel.findOne({ userId }).lean(),
      this.model.distinct('account', { userId, account: { $nin: [null, ''] } }),
    ]);
    const accounts = [...new Set([...(doc?.accounts ?? []), ...used])];
    return { categories: doc?.categories ?? [], accounts };
  }

  async updateSettings(userId: string, dto: UpdateExpenseSettingsDto) {
    const set: Partial<ExpenseSettings> = {};
    if (dto.categories) {
      const seen = new Set<string>();
      set.categories = dto.categories
        .map((c) => ({
          name: cleanCategory(c.name),
          emoji: c.emoji?.trim() || '🏷️',
          type: c.type ?? 'debit',
        }))
        .filter(
          (c) =>
            !seen.has(c.name.toLowerCase()) && !!seen.add(c.name.toLowerCase()),
        );
    }
    if (dto.accounts)
      set.accounts = [
        ...new Set(dto.accounts.map((a) => a.trim()).filter(Boolean)),
      ];
    await this.settingsModel.updateOne(
      { userId },
      { $set: set },
      { upsert: true },
    );
    return this.settings(userId);
  }

  /** 🔎 "ravi kirana", "electricity", "HDFC" → matching entries, newest first (merchant · note · category · bank) */
  async search(
    userId: string,
    q: string,
    limit = 20,
    range: ExpenseRangeQueryDto = {},
  ) {
    const words = queryWords(q);
    if (!words.length) return [];
    const re = anchorRegex(words);
    const candidates = await this.model
      .find({
        ...this.where(userId, range),
        $or: [
          { merchant: re },
          { note: re },
          { category: re },
          { account: re },
        ],
      })
      .sort({ date: -1 })
      .limit(300)
      .lean();
    return candidates
      .filter((e) =>
        hasAll(
          [e.merchant, e.note, e.category, e.account].filter(Boolean).join(' '),
          words,
        ),
      )
      .slice(0, limit);
  }

  async findOne(userId: string, id: string) {
    const doc = await this.model.findOne({ _id: id, userId }).lean();
    if (!doc) throw new NotFoundException('Expense not found');
    return doc;
  }

  async update(userId: string, id: string, dto: UpdateExpenseDto) {
    const update: Partial<Expense> = {};
    if (dto.amount !== undefined) update.amount = roundMoney(dto.amount);
    if (dto.type !== undefined) update.type = dto.type;
    if (dto.category !== undefined)
      update.category = cleanCategory(dto.category);
    if (dto.note !== undefined) update.note = dto.note.trim();
    if (dto.date !== undefined) {
      update.date = new Date(dto.date);
      update.noTime = dto.noTime ?? false; // a new date from the app comes with a time
    }
    if (dto.currency !== undefined) update.currency = dto.currency;
    if (dto.account !== undefined) update.account = dto.account.trim();
    const doc = await this.model
      .findOneAndUpdate({ _id: id, userId }, { $set: update }, { new: true })
      .lean();
    if (!doc) throw new NotFoundException('Expense not found');
    // 🧠 I changed a statement entry's category → remember it for that merchant next time
    const key = ruleKey(doc.type, doc.merchant);
    if (update.category && key)
      await this.rules.updateOne(
        { userId, key },
        { $set: { category: update.category } },
        { upsert: true },
      );
    return doc;
  }

  /** 🗑️ "Start fresh": every expense of mine (lend & borrow, notes, learned categories stay) */
  async removeAll(userId: string) {
    const res = await this.model.deleteMany({ userId });
    return { deleted: res.deletedCount };
  }

  async remove(userId: string, id: string) {
    const res = await this.model.deleteOne({ _id: id, userId });
    if (!res.deletedCount) throw new NotFoundException('Expense not found');
    return { deleted: true };
  }
}
