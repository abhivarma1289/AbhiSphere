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
}

export const NoteSchema = SchemaFactory.createForClass(Note);

// List view: my notes, pinned first, newest first
NoteSchema.index({ userId: 1, pinned: -1, updatedAt: -1 });
