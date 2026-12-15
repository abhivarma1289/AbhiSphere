import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type DebtDirection = 'borrowed' | 'lent';

/** The other person (typed, or picked from the phone's contacts). */
@Schema({ _id: false })
export class DebtPerson {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ trim: true })
  phone?: string;
}
export const DebtPersonSchema = SchemaFactory.createForClass(DebtPerson);

/** One repayment (part or full). */
@Schema()
export class DebtPayment {
  _id: Types.ObjectId;

  @Prop({ required: true, min: 0 })
  amount: number;

  @Prop({ required: true, type: Date })
  date: Date;

  @Prop({ default: '', trim: true })
  note: string;
}
export const DebtPaymentSchema = SchemaFactory.createForClass(DebtPayment);

export type DebtDocument = HydratedDocument<Debt>;

/**
 * 🤝 Money between me and someone (N15 — borrow / lend & splits).
 *   borrowed = I took it, I must give it back ("6k from Jagadesh, return in 1 month")
 *   lent     = I gave it, they owe me (also what a bill split creates for each friend)
 * Repaid in parts → `payments`; fully repaid → `settledAt`.
 */
@Schema({ timestamps: true })
export class Debt {
  @Prop({ required: true, index: true })
  userId: string; // Firebase uid — every query filters by this

  @Prop({ required: true, enum: ['borrowed', 'lent'] })
  direction: DebtDirection;

  @Prop({ type: DebtPersonSchema, required: true })
  person: DebtPerson;

  @Prop({ required: true, min: 0 })
  amount: number;

  @Prop({ default: 'INR' })
  currency: string;

  @Prop({ required: true, type: Date })
  date: Date; // when the money changed hands

  @Prop({ type: Date })
  dueAt?: Date; // give back / get back by

  @Prop({ default: '', trim: true })
  note: string;

  @Prop({ type: [DebtPaymentSchema], default: [] })
  payments: DebtPayment[];

  @Prop({ type: Date })
  settledAt?: Date; // fully paid back

  @Prop()
  splitId?: string; // created by "split a bill" (same id for everyone in that split)

  /** ⏰ Wave 5: next return-date reminder (day before · on the day · 3 and 7 days late) */
  @Prop({ type: Date })
  nextRemindAt?: Date;

  @Prop({ type: Date })
  snoozeUntil?: Date;
}

export const DebtSchema = SchemaFactory.createForClass(Debt);
DebtSchema.index({ userId: 1, settledAt: 1, dueAt: 1 });
DebtSchema.index(
  { nextRemindAt: 1 },
  { partialFilterExpression: { nextRemindAt: { $exists: true } } },
);
