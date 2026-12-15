import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import type { ChatRole } from '../../ai/providers/chat-provider';
import { Remind, RemindSchema } from '../../notes/schemas/note.schema';

/** A note the AI used for an answer (RAG). Only id + title — not the text. */
@Schema({ _id: false })
export class MessageSource {
  @Prop({ required: true })
  noteId: string;

  @Prop({ required: true })
  title: string;
}
export const MessageSourceSchema = SchemaFactory.createForClass(MessageSource);

/** ✍️ Something the AI PROPOSED to save (Wave 3 step 2b) — runs only after the user confirms. */
@Schema({ _id: false })
export class StoredAction {
  @Prop({ required: true })
  id: string;

  @Prop({
    required: true,
    enum: [
      'create_task',
      'create_note',
      'complete_task',
      'add_expense',
      'add_debt',
    ],
  })
  kind:
    | 'create_task'
    | 'create_note'
    | 'complete_task'
    | 'add_expense'
    | 'add_debt';

  @Prop({ required: true })
  title: string;

  @Prop()
  content?: string;

  @Prop({ type: Date })
  dueAt?: Date;

  @Prop({ enum: ['low', 'medium', 'high'] })
  priority?: 'low' | 'medium' | 'high';

  /** create_task: 🔔 reminder settings (N13) */
  @Prop({ type: RemindSchema, default: undefined })
  remind?: Remind;

  @Prop()
  noteId?: string;

  /** add_expense: 💸 amount · spent/received · category · when */
  @Prop()
  amount?: number;

  @Prop({ type: String, enum: ['debit', 'credit'] })
  expenseType?: 'debit' | 'credit';

  @Prop()
  category?: string;

  /** add_debt: 🤝 who · borrowed / lent */
  @Prop()
  person?: string;

  @Prop({ type: String, enum: ['borrowed', 'lent'] })
  debtDirection?: 'borrowed' | 'lent';

  @Prop({ type: Date })
  date?: Date;

  @Prop({
    required: true,
    enum: ['pending', 'saving', 'saved', 'cancelled'],
    default: 'pending',
  })
  status: 'pending' | 'saving' | 'saved' | 'cancelled';

  @Prop()
  resultNoteId?: string;
}
export const StoredActionSchema = SchemaFactory.createForClass(StoredAction);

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

  /** Assistant replies: things it proposed to save (cards with Save / Cancel) */
  @Prop({ type: [StoredActionSchema], default: undefined })
  actions?: StoredAction[];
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

  /** true once the AI named this chat (named only once — the user's own rename will win later) */
  @Prop({ default: false })
  aiTitled: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export const ConversationSchema = SchemaFactory.createForClass(Conversation);

// Sidebar list: my chats, most recently used first
ConversationSchema.index({ userId: 1, updatedAt: -1 });
