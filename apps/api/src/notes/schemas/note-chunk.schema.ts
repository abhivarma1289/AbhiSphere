import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type NoteChunkDocument = HydratedDocument<NoteChunk>;

/**
 * One piece of an uploaded document, with its OWN report card (embedding).
 * Playground 11: many sharp cards beat one blurry card for a long document.
 */
@Schema({ collection: 'note_chunks', timestamps: true })
export class NoteChunk {
  @Prop({ required: true, index: true })
  userId: string; // 🔒 every search filters by this — same rule as notes

  @Prop({ required: true, index: true })
  noteId: string; // which document (note) this chunk belongs to

  @Prop({ required: true })
  index: number; // 0, 1, 2… = position in the document (chunk 1 of 12…)

  @Prop({ required: true })
  text: string;

  @Prop({ type: [Number], select: false })
  embedding?: number[];

  @Prop({ type: String })
  embeddingModel?: string;
}

export const NoteChunkSchema = SchemaFactory.createForClass(NoteChunk);
