import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type NoteDocument = HydratedDocument<Note>;

/** Where a note came from (only set for uploaded files and voice notes). */
@Schema({ _id: false })
export class FileSource {
  @Prop({ required: true, enum: ['file', 'voice'] })
  kind: 'file' | 'voice'; // uploaded document/photo, or a recorded voice note

  @Prop({ required: true })
  fileName: string;

  @Prop({ required: true })
  mimeType: string;

  @Prop({ required: true })
  size: number; // bytes

  @Prop()
  fileId?: string; // the ORIGINAL file in GridFS (missing = uploaded before originals were kept)

  @Prop()
  ocr?: boolean; // true = text was read from an image/scan by AI (may contain small mistakes)
}
export const FileSourceSchema = SchemaFactory.createForClass(FileSource);

export type TodoPriority = 'low' | 'medium' | 'high';

/** 🔔 Reminder settings of a task (N13) — see notes/remind.ts. Missing = "at the due time". */
@Schema({ _id: false })
export class Remind {
  @Prop({ default: true })
  atDue: boolean;

  @Prop({ type: [Number], default: [] })
  before: number[]; // minutes before the due time

  @Prop()
  everyMin?: number; // repeat every N minutes…

  @Prop({ type: String, enum: ['done', 'due'] })
  until?: 'done' | 'due'; // …until ticked off / until the due time

  @Prop({ type: [Date], default: [] })
  custom: Date[];
}
export const RemindSchema = SchemaFactory.createForClass(Remind);

/**
 * ✅ The to-do part of a note (Wave 2 "One Vault"). A note WITH `todo` is a task:
 * it can be ticked off, have a due time and a priority — and it's still a searchable note.
 */
@Schema({ _id: false })
export class Todo {
  @Prop({ default: false })
  done: boolean;

  @Prop({ type: Date })
  dueAt?: Date;

  @Prop({ type: Date })
  doneAt?: Date;

  @Prop({ type: String, enum: ['low', 'medium', 'high'], default: 'medium' })
  priority: TodoPriority;

  @Prop({ type: RemindSchema, default: undefined })
  remind?: Remind;

  /** ⏰ Wave 5: when the scheduler should ping next (worked out from dueAt + remind; unset = nothing to send) */
  @Prop({ type: Date })
  nextRemindAt?: Date;

  /** "Snooze 1 h" from the notification */
  @Prop({ type: Date })
  snoozeUntil?: Date;

  @Prop({ type: Date })
  lastRemindedAt?: Date;
}
export const TodoSchema = SchemaFactory.createForClass(Todo);

@Schema({ timestamps: true })
export class Note {
  @Prop({ required: true, index: true })
  userId: string; // Firebase uid — every query filters by this

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ default: '' })
  content: string;

  @Prop({ type: [String], default: [] })
  tags: string[];

  @Prop({ default: false })
  pinned: boolean;

  @Prop({ type: [Number], select: false })
  embedding?: number[];

  @Prop({ type: String })
  embeddingModel?: string;

  /**
   * Set for UPLOADED documents. Documents are long → they are searched through
   * their chunks (note_chunks collection), not through one note-level embedding.
   */
  @Prop({ type: FileSourceSchema, default: undefined })
  source?: FileSource;

  /** set → this note is also a task (missing = a plain note) */
  @Prop({ type: TodoSchema, default: undefined })
  todo?: Todo;
}

export const NoteSchema = SchemaFactory.createForClass(Note);

// List view: my notes, pinned first, newest first
NoteSchema.index({ userId: 1, pinned: -1, updatedAt: -1 });
// Tasks view / "Today": my open tasks by due time
NoteSchema.index({ userId: 1, 'todo.done': 1, 'todo.dueAt': 1 });
// ⏰ the scheduler: "which reminders are due now?" (only tasks that have one)
NoteSchema.index(
  { 'todo.nextRemindAt': 1 },
  { partialFilterExpression: { 'todo.nextRemindAt': { $exists: true } } },
);
