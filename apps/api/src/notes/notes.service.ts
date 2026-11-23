import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model } from 'mongoose';
import { Note, NoteDocument } from './schemas/note.schema';
import { CreateNoteDto } from './dto/create-note.dto';
import { UpdateNoteDto } from './dto/update-note.dto';
import { ListNotesQueryDto } from './dto/list-notes-query.dto';
import {
  EMBEDDING_PROVIDER,
  type EmbeddingProvider,
} from '../ai/providers/embedding-provider';

/** Trim, drop empties and duplicates. */
function cleanTags(tags?: string[]): string[] | undefined {
  if (!tags) return undefined;
  return [...new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))];
}

/** How many notes to embed per request (providers limit batch size). */
const BATCH_SIZE = 50;

/** One search result: the note fields we return + how close it was (0–1). */
type SearchHit = Pick<Note, 'title' | 'content' | 'tags' | 'pinned'> & {
  _id: unknown;
  createdAt: Date;
  updatedAt: Date;
  score: number;
};

/** Name of the Atlas vector search index on the notes collection. */
const VECTOR_INDEX = 'notes_vector_index';

/**
 * Below this score a note is "not really related" — don't show it.
 * Mongo's score = (1 + cosine) / 2, so 0.8 here ≈ 0.6 cosine. Tune it with real notes.
 */
const MIN_SCORE = 0.8;

function textForEmbedding(title: string, content: string): string {
  return `${title}\n${content}`.trim();
}

@Injectable()
export class NotesService implements OnModuleInit {
  private readonly logger = new Logger(NotesService.name);

  constructor(
    @InjectModel(Note.name) private readonly noteModel: Model<NoteDocument>,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddings: EmbeddingProvider,
  ) {}

  /**
   * Runs once when the API starts: make sure the vector index exists.
   * Must NEVER crash startup — if it fails, CRUD still works, only search won't.
   */
  async onModuleInit() {
    // The raw MongoDB collection behind the Mongoose model (same `col` as in playground 08)
    const col = this.noteModel.collection;
    const dims = this.embeddings.dimensions; // from .env via the provider — index and vectors always match

    // ONE try around everything: if anything fails, warn and keep the API running.
    try {
      const existing = await col.listSearchIndexes(VECTOR_INDEX).toArray();
      if (existing.length > 0) {
        this.logger.log(`Vector index "${VECTOR_INDEX}" already exists.`);
        return;
      }

      // Not waiting for READY: Mongo builds it in the background, startup stays fast.
      await col.createSearchIndex({
        name: VECTOR_INDEX,
        type: 'vectorSearch',
        definition: {
          fields: [
            {
              type: 'vector',
              path: 'embedding',
              numDimensions: dims,
              similarity: 'cosine',
            },
            { type: 'filter', path: 'userId' }, // lets every search stay inside ONE user's notes
          ],
        },
      });
      this.logger.log(`Created vector index "${VECTOR_INDEX}" (${dims} dims).`);
    } catch (error) {
      this.logger.warn(
        `Could not ensure vector index "${VECTOR_INDEX}": ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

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

  /**
   * Search MY notes by meaning: question → report card → nearest notes.
   */
  async search(userId: string, q: string, limit: number) {
    // 1) The QUESTION gets a report card too — from the SAME provider/model as the notes,
    //    otherwise the two cards aren't comparable. AI errors bubble up → AiErrorFilter → 429/503.
    const [queryVector] = await this.embeddings.embed([q]);

    // 2) Ask Mongo for the notes whose cards are closest to the question's card.
    const results = await this.noteModel.aggregate<SearchHit>([
      {
        $vectorSearch: {
          index: VECTOR_INDEX,
          path: 'embedding',
          queryVector,
          numCandidates: limit * 10, // look at 10x more than we return → better quality
          limit,
          filter: { userId }, // 🔒 ONLY my notes. userId comes from the verified token.
        },
      },
      {
        // aggregate() ignores select:false → list fields explicitly, WITHOUT `embedding`.
        $project: {
          title: 1,
          content: 1,
          tags: 1,
          pinned: 1,
          createdAt: 1,
          updatedAt: 1,
          score: { $meta: 'vectorSearchScore' },
        },
      },
    ]);

    // 3) Vector search ALWAYS returns the "closest" notes, even for nonsense questions.
    //    Keep only the ones that are actually related.
    return { items: results.filter((r) => r.score >= MIN_SCORE) };
  }

  async remove(userId: string, id: string) {
    const res = await this.noteModel.deleteOne({ _id: id, userId });
    if (res.deletedCount === 0) throw new NotFoundException('Note not found');
    return { ok: true };
  }

  /**
   * Gives report cards to MY notes that don't have one (or were made by another model).
   * Embeds in batches of BATCH_SIZE — one request per batch, one DB round-trip per batch.
   */
  async backfillEmbeddings(
    userId: string,
  ): Promise<{ embedded: number; failed: number }> {
    // $ne also matches notes where the field is missing → covers "never embedded" AND "old model"
    const notes = await this.noteModel
      .find({ userId, embeddingModel: { $ne: this.embeddings.model } })
      .select('title content')
      .lean();

    if (notes.length === 0) return { embedded: 0, failed: 0 };

    let embedded = 0;
    let failed = 0;

    for (let i = 0; i < notes.length; i += BATCH_SIZE) {
      const batch = notes.slice(i, i + BATCH_SIZE);
      try {
        // ONE embed call for the whole batch; vectors[j] belongs to batch[j]
        const vectors = await this.embeddings.embed(
          batch.map((n) => textForEmbedding(n.title, n.content)),
        );
        // ONE database round-trip for the whole batch
        await this.noteModel.bulkWrite(
          batch.map((n, j) => ({
            updateOne: {
              filter: { _id: n._id },
              update: {
                $set: {
                  embedding: vectors[j],
                  embeddingModel: this.embeddings.model,
                },
              },
            },
          })),
        );
        embedded += batch.length;
      } catch (error) {
        // count it, log it (ids only), and CONTINUE with the next batch
        failed += batch.length;
        this.logger.warn(
          `Embedding failed for batch starting with note ${batch[0]._id.toString()}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    return { embedded, failed };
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
