import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type NoteDocument = HydratedDocument<Note>;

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
}

export const NoteSchema = SchemaFactory.createForClass(Note);

// List view: my notes, pinned first, newest first
NoteSchema.index({ userId: 1, pinned: -1, updatedAt: -1 });
