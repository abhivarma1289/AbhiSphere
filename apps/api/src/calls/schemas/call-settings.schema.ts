import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/** 📞 Phone-call reminders for one user: their number + what may call them. */
@Schema({ timestamps: true, collection: 'call_settings' })
export class CallSettings {
  @Prop({ required: true, unique: true })
  userId: string;

  /** your mobile, international format: +919876543210 */
  @Prop()
  phone?: string;

  /** first name, to greet you on the call ("Hi Abhi") */
  @Prop()
  name?: string;

  @Prop({ default: false })
  tasks: boolean;

  @Prop({ default: false })
  debts: boolean;

  @Prop({ default: false })
  vault: boolean;

  /** 🛡️ cost guard: calls placed today (India day) */
  @Prop({ default: '' })
  dayKey: string;

  @Prop({ default: 0 })
  callsToday: number;

  /** "task:<id>" → last call time — the same reminder rings at most once an hour */
  @Prop({ type: Map, of: Date, default: {} })
  lastByItem: Map<string, Date>;
}
export const CallSettingsSchema = SchemaFactory.createForClass(CallSettings);
