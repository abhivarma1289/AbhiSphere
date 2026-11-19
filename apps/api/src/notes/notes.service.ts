import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model } from 'mongoose';
import { Note, NoteDocument } from './schemas/note.schema';
import { CreateNoteDto } from './dto/create-note.dto';
import { UpdateNoteDto } from './dto/update-note.dto';
import { ListNotesQueryDto } from './dto/list-notes-query.dto';
import {
  EMBEDDING_PROVIDER,
  type EmbeddingProvider,
} from 'src/ai/providers/embedding-provider';

/** Trim, drop empties and duplicates. */
function cleanTags(tags?: string[]): string[] | undefined {
  if (!tags) return undefined;
  return [...new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))];
}

function textForEmbedding(title: string, content: string): string {
  return `${title}\n${content}`.trim();
}

@Injectable()
export class NotesService {
  private readonly logger = new Logger(NotesService.name);

  constructor(
    @InjectModel(Note.name) private readonly noteModel: Model<NoteDocument>,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddings: EmbeddingProvider,
  ) {}

  async create(userId: string, dto: CreateNoteDto) {
    const note = await this.noteModel.create({
      userId,
      title: dto.title,
      content: dto.content ?? '',
      tags: cleanTags(dto.tags) ?? [],
      pinned: dto.pinned ?? false,
    });

    await this.embedAndStore(note._id.toString(), note.title, note.content);

    // `note` is the object from BEFORE the update, so the vector never goes to the browser.
    return note;
  }

  async findAll(userId: string, query: ListNotesQueryDto) {
    const filter: FilterQuery<NoteDocument> = { userId };
    if (query.tag) filter.tags = query.tag.toLowerCase();

    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const [items, total] = await Promise.all([
      this.noteModel
        .find(filter)
        .sort({ pinned: -1, updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.noteModel.countDocuments(filter),
    ]);
    return { items, page, limit, total };
  }

  async findOne(userId: string, id: string) {
    const doc = await this.noteModel.findOne({ _id: id, userId }).lean();
    if (!doc) throw new NotFoundException('Note not found');
    return doc;
  }

  async update(userId: string, id: string, dto: UpdateNoteDto) {
    // Copy ONLY allowed fields — never spread client input into a DB write.
    const update: Partial<Pick<Note, 'title' | 'content' | 'tags' | 'pinned'>> =
      {};
    if (dto.title !== undefined) update.title = dto.title;
    if (dto.content !== undefined) update.content = dto.content;
    if (dto.tags !== undefined) update.tags = cleanTags(dto.tags);
    if (dto.pinned !== undefined) update.pinned = dto.pinned;

    const doc = await this.noteModel
      .findOneAndUpdate({ _id: id, userId }, { $set: update }, { new: true })
      .lean();
    if (!doc) throw new NotFoundException('Note not found');

    // Re-embed ONLY if the text changed. Pin/tag changes don't change the meaning,
    // so they'd just waste a request. Use `doc` (after the update) — the request may
    // contain only the title, but the report card needs BOTH current title and content.
    const textChanged = dto.title !== undefined || dto.content !== undefined;
    if (textChanged) {
      await this.embedAndStore(doc._id.toString(), doc.title, doc.content);
    }

    return doc;
  }

  async remove(userId: string, id: string) {
    const res = await this.noteModel.deleteOne({ _id: id, userId });
    if (res.deletedCount === 0) throw new NotFoundException('Note not found');
    return { ok: true };
  }

  /**
   * Shared by create() and update(): make the note's report card and save it.
   * Best-effort — if AI fails, the note itself is already saved; we just log it
   * (by id only, never the private text) and search won't find it until a backfill.
   */
  private async embedAndStore(noteId: string, title: string, content: string) {
    try {
      const [vector] = await this.embeddings.embed([
        textForEmbedding(title, content),
      ]);
      await this.noteModel.updateOne(
        { _id: noteId },
        { $set: { embedding: vector, embeddingModel: this.embeddings.model } },
      );
    } catch (error) {
      this.logger.warn(
        `Embedding failed for note ${noteId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
