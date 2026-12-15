import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ExpenseDocument = HydratedDocument<Expense>;
export type ExpenseType = 'debit' | 'credit';

/**
 * 💸 One money entry (Wave 3 — Expenses).
 *   debit  = money OUT (spent: food, rent, bills…)
 *   credit = money IN  (salary, refund, gift…)
 * Month totals: savings = credit − debit.
 */
@Schema({ timestamps: true })
export class Expense {
  @Prop({ required: true, index: true })
  userId: string; // Firebase uid — every query filters by this

  @Prop({ required: true, enum: ['debit', 'credit'], default: 'debit' })
  type: ExpenseType;

  @Prop({ required: true, min: 0 })
  amount: number; // always positive; `type` says in or out (rounded to 2 decimals)

  @Prop({ default: 'INR' })
  currency: string;

  @Prop({ required: true, trim: true, default: 'Other' })
  category: string;

  @Prop({ default: '', trim: true })
  note: string; // "Lunch with Ravi"

  @Prop({ required: true, type: Date })
  date: Date; // when it happened
}

export const ExpenseSchema = SchemaFactory.createForClass(Expense);

// "my expenses this month, newest first" + month totals
ExpenseSchema.index({ userId: 1, date: -1 });
