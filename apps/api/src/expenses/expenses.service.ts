import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, type FilterQuery } from 'mongoose';
import { Expense, ExpenseRule } from './schemas/expense.schema';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';
import {
  ExpenseRangeQueryDto,
  ListExpensesQueryDto,
} from './dto/list-expenses-query.dto';
import { TRANSFER, cleanCategory, roundMoney, ruleKey } from './categories';

export interface ExpenseSummary {
  credit: number; // money in
  debit: number; // money out
  savings: number; // credit − debit
  count: number;
  /** spending per category, biggest first (debits only) */
  byCategory: { category: string; total: number; count: number }[];
}

@Injectable()
export class ExpensesService {
  constructor(
    @InjectModel(Expense.name) private readonly model: Model<Expense>,
    @InjectModel(ExpenseRule.name) private readonly rules: Model<ExpenseRule>,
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
        .sort({ date: -1, createdAt: -1 })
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
    };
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

  async remove(userId: string, id: string) {
    const res = await this.model.deleteOne({ _id: id, userId });
    if (!res.deletedCount) throw new NotFoundException('Expense not found');
    return { deleted: true };
  }
}
