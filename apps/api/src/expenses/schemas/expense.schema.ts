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

  @Prop({ trim: true })
  merchant?: string;

  @Prop({ trim: true })
  account?: string; // which bank / card: "HDFC Savings", "ICICI Credit Card" (picked on statement upload) // who got / sent the money ("Swiggy", "Ravi Kumar") — statements fill this

  @Prop({
    type: String,
    enum: ['manual', 'chat', 'import', 'sync'],
    default: 'manual',
  })
  source: 'manual' | 'chat' | 'import' | 'sync'; // typed in · AI chat · bank statement · Gmail/SMS alert

  @Prop()
  sourceRef?: string; // sync: a fingerprint of the alert (the same alert is never added twice)

  @Prop({ required: true, type: Date })
  date: Date; // when it happened

  @Prop({ default: false })
  noTime: boolean; // true = only the DAY is known (statements without times) → the app hides the time
}

export const ExpenseSchema = SchemaFactory.createForClass(Expense);

// "my expenses this month, newest first" + month totals
ExpenseSchema.index({ userId: 1, date: -1 });
ExpenseSchema.index(
  { userId: 1, sourceRef: 1 },
  { unique: true, partialFilterExpression: { sourceRef: { $exists: true } } },
);

/**
 * 🧠 "Ravi Kirana is Groceries" — learned from YOUR corrections, applied to the next statement.
 * key = the merchant name, lower-case letters/digits only.
 */
@Schema({ timestamps: true, collection: 'expense_rules' })
export class ExpenseRule {
  @Prop({ required: true })
  userId: string;

  @Prop({ required: true })
  key: string;

  @Prop({ required: true })
  category: string;
}
export const ExpenseRuleSchema = SchemaFactory.createForClass(ExpenseRule);
ExpenseRuleSchema.index({ userId: 1, key: 1 }, { unique: true });

/** A category the user made themselves ("Pets 🐶", "Gym 🏋️"). */
@Schema({ _id: false })
export class CustomCategory {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ default: '🏷️' })
  emoji: string;

  @Prop({ type: String, enum: ['debit', 'credit', 'both'], default: 'debit' })
  type: 'debit' | 'credit' | 'both';
}
export const CustomCategorySchema =
  SchemaFactory.createForClass(CustomCategory);

/** ⚙️ My expense settings: my own categories + my bank accounts (one document per user). */
@Schema({ timestamps: true, collection: 'expense_settings' })
export class ExpenseSettings {
  @Prop({ required: true, unique: true })
  userId: string;

  @Prop({ type: [CustomCategorySchema], default: [] })
  categories: CustomCategory[];

  @Prop({ type: [String], default: [] })
  accounts: string[];

  /** 🔄 Gmail / SMS auto-sync: the personal sync key — only its SHA-256 fingerprint is stored */
  @Prop()
  syncKeyHash?: string;

  @Prop({ type: Date })
  lastSyncAt?: Date;

  @Prop()
  lastSyncAdded?: number;
}
export const ExpenseSettingsSchema =
  SchemaFactory.createForClass(ExpenseSettings);
ExpenseSettingsSchema.index(
  { syncKeyHash: 1 },
  { unique: true, partialFilterExpression: { syncKeyHash: { $exists: true } } },
);
