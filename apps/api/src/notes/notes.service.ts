import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Collection, FilterQuery, Model } from 'mongoose';
import { Note, NoteDocument } from './schemas/note.schema';
import { NoteChunk, NoteChunkDocument } from './schemas/note-chunk.schema';
import { chunkText } from './chunking';
import {
  extractText,
  titleFromFileName,
  type UploadedFileLike,
} from './text-extraction';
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

/** Same kind of index, on the chunks of uploaded documents. */
const CHUNK_VECTOR_INDEX = 'note_chunks_vector_index';

/** Max characters per document chunk (~ a few paragraphs). */
const CHUNK_MAX_CHARS = 1000;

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
    @InjectModel(NoteChunk.name)
    private readonly chunkModel: Model<NoteChunkDocument>,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddings: EmbeddingProvider,
  ) {}

  /**
   * Runs once when the API starts: make sure the vector index exists.
   * Must NEVER crash startup — if it fails, CRUD still works, only search won't.
   */
  async onModuleInit() {
    // Same index for notes AND for document chunks (both have embedding + userId).
    await this.ensureVectorIndex(this.noteModel.collection, VECTOR_INDEX);
    await this.ensureVectorIndex(
      this.chunkModel.collection,
      CHUNK_VECTOR_INDEX,
    );
  }

  /** Your onModuleInit logic, reused for any collection. Never crashes startup. */
  private async ensureVectorIndex(col: Collection, name: string) {
    const dims = this.embeddings.dimensions; // from .env via the provider — index and vectors always match

    // ONE try around everything: if anything fails, warn and keep the API running.
    try {
      const existing = await col.listSearchIndexes(name).toArray();
      if (existing.length > 0) {
        this.logger.log(`Vector index "${name}" already exists.`);
        return;
      }

      // Not waiting for READY: Mongo builds it in the background, startup stays fast.
      await col.createSearchIndex({
        name,
        type: 'vectorSearch',
        definition: {
          fields: [
            {
              type: 'vector',
              path: 'embedding',
              numDimensions: dims,
              similarity: 'cosine',
            },
            { type: 'filter', path: 'userId' }, // lets every search stay inside ONE user's data
          ],
        },
      });
      this.logger.log(`Created vector index "${name}" (${dims} dims).`);
    } catch (error) {
      this.logger.warn(
        `Could not ensure vector index "${name}": ${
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
    if (textChanged && doc.source) {
      // uploaded document: its chunks describe the OLD text → replace them
      await this.replaceChunks(userId, doc._id.toString(), doc.content);
    } else if (textChanged) {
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
    // a deleted document must not stay searchable through its chunks
    await this.chunkModel.deleteMany({ userId, noteId: id });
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
      .find({
        userId,
        embeddingModel: { $ne: this.embeddings.model },
        source: { $exists: false }, // uploaded documents use chunks, not a note embedding
      })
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

  // ─────────────── 📄 Documents (L3) ───────────────

  /**
   * Upload: file → text → a Note (with `source`) → chunks with their own embeddings.
   * The text is saved even if embedding fails (same rule as notes: AI never blocks saving).
   */
  async uploadDocument(userId: string, file: UploadedFileLike) {
    const text = await extractText(file); // 400/413/422 with a clear message if unreadable

    const note = await this.noteModel.create({
      userId,
      title: titleFromFileName(file.originalname),
      content: text,
      tags: ['document'],
      source: {
        kind: 'file',
        fileName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
      },
    });

    const result = await this.replaceChunks(userId, note._id.toString(), text);
    return { note, ...result };
  }

  /** Old chunks out, new chunks in (used by upload AND by editing a document). */
  /**
   * Old chunks out, new chunks in — ALL or NOTHING.
   * `embeddingModel` on the note = "this document is fully indexed with this model"
   * (the web shows a Retry button when it's missing).
   */
  private async replaceChunks(userId: string, noteId: string, text: string) {
    await this.chunkModel.deleteMany({ userId, noteId });
    try {
      const chunks = await this.ingestChunks(userId, noteId, text);
      await this.noteModel.updateOne(
        { _id: noteId, userId },
        { $set: { embeddingModel: this.embeddings.model } },
      );
      return { chunks, embedded: true };
    } catch (error) {
      // a later batch failed (e.g. 429 rate limit) → remove the batches that DID save,
      // so the document is never "half searchable"
      await this.chunkModel.deleteMany({ userId, noteId });
      await this.noteModel.updateOne(
        { _id: noteId, userId },
        { $unset: { embeddingModel: 1 } },
      );
      this.logger.warn(
        `Chunk embedding failed for document ${noteId}: ${
          error instanceof Error ? error.message.slice(0, 200) : String(error)
        }`,
      );
      return { chunks: 0, embedded: false };
    }
  }

  /** Retry indexing a document (e.g. after a 429 rate limit). */
  async reindexDocument(userId: string, id: string) {
    const note = await this.noteModel.findOne({ _id: id, userId }).lean();
    if (!note) throw new NotFoundException('Note not found');
    if (!note.source) {
      throw new BadRequestException(
        'Only uploaded documents can be re-indexed.',
      );
    }
    return this.replaceChunks(userId, id, note.content);
  }

  /**
   * 🧠 YOUR PART — the "ingestion pipeline": text → chunks → embeddings → stored.
   * Returns how many chunks were saved.
   */
  private async ingestChunks(
    userId: string,
    noteId: string,
    text: string,
  ): Promise<number> {
    // 1) cut the text into chunks
    const pieces = chunkText(text, CHUNK_MAX_CHARS);

    // 2) embed + save in batches: one embed request and ONE insertMany per batch.
    //    No try/catch here on purpose: replaceChunks() catches, logs, and keeps the document.
    for (let i = 0; i < pieces.length; i += BATCH_SIZE) {
      const batch = pieces.slice(i, i + BATCH_SIZE);
      const vectors = await this.embeddings.embed(batch); // vectors[j] belongs to batch[j]

      await this.chunkModel.insertMany(
        batch.map((piece, j) => ({
          userId,
          noteId,
          index: i + j, // position in the WHOLE document (batch start + position in batch)
          text: piece,
          embedding: vectors[j],
          embeddingModel: this.embeddings.model,
        })),
      );
    }

    return pieces.length;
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
