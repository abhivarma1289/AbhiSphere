import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import type { ChatRole } from '../../ai/providers/chat-provider';

/** A note the AI used for an answer (RAG). Only id + title — not the text. */
@Schema({ _id: false })
export class MessageSource {
  @Prop({ required: true })
  noteId: string;

  @Prop({ required: true })
  title: string;
}
export const MessageSourceSchema = SchemaFactory.createForClass(MessageSource);

/** One message inside a conversation (stored INSIDE the conversation document). */
@Schema({ _id: false })
export class StoredMessage {
  @Prop({ required: true, enum: ['user', 'assistant'] })
  role: ChatRole;

  @Prop({ required: true })
  content: string;

  @Prop({ default: () => new Date() })
  createdAt: Date;

  /** Assistant replies made with "Use my notes": the notes it was given, as [1], [2]… */
  @Prop({ type: [MessageSourceSchema], default: undefined })
  sources?: MessageSource[];
}
export const StoredMessageSchema = SchemaFactory.createForClass(StoredMessage);

export type ConversationDocument = HydratedDocument<Conversation>;

/**
 * A chat = the `history` list from playground 09, but saved in Mongo per user.
 * Messages are embedded: we always load a chat together with its messages.
 */
@Schema({ timestamps: true })
export class Conversation {
  @Prop({ required: true, index: true })
  userId: string; // Firebase uid — every query filters by this

  @Prop({ required: true, trim: true, default: 'New chat' })
  title: string;

  @Prop({ type: [StoredMessageSchema], default: [] })
  messages: StoredMessage[];

  createdAt: Date;
  updatedAt: Date;
}

export const ConversationSchema = SchemaFactory.createForClass(Conversation);

// Sidebar list: my chats, most recently used first
ConversationSchema.index({ userId: 1, updatedAt: -1 });
