import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/** 🔔 One device that gets push notifications (a phone's Chrome, a laptop…). */
@Schema({ timestamps: true, collection: 'push_subscriptions' })
export class PushSubscription {
  @Prop({ required: true, index: true })
  userId: string;

  @Prop({ required: true, unique: true })
  endpoint: string; // the browser's push address (Google's FCM URL for Chrome)

  @Prop({ required: true })
  p256dh: string; // encryption keys — only this browser can read what we send

  @Prop({ required: true })
  auth: string;

  @Prop()
  userAgent?: string;

  /** 📞 this device gets reminders as a ringing "Aura is calling" (answer → a voice call) */
  @Prop({ default: false })
  callStyle: boolean;
}
export const PushSubscriptionSchema =
  SchemaFactory.createForClass(PushSubscription);
