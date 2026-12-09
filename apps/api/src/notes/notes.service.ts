import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Collection, FilterQuery, Model } from 'mongoose';
import { FileSource, Note, NoteDocument } from './schemas/note.schema';
import { NoteChunk, NoteChunkDocument } from './schemas/note-chunk.schema';
import { chunkText } from './chunking';
import {
  audioTypeOf,
  extractText,
  safeContentType,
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
import { OcrService } from '../ai/ocr.service';
import { TranscriptionService } from '../ai/transcription.service';
import { withAiRetry } from '../ai/retry';
import { FileStorageService } from './file-storage.service';

/** Trim, drop empties and duplicates. */
function cleanTags(tags?: string[]): string[] | undefined {
  if (!tags) return undefined;
  return [...new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))];
}

/** How many notes to embed per request (providers limit batch size). */
const BATCH_SIZE = 50;

/** One search result: the note fields we return + how close it was (0–1). */
export type SearchHit = Pick<
  Note,
  'title' | 'content' | 'tags' | 'pinned' | 'source'
> & {
  _id: unknown;
  createdAt: Date;
  updatedAt: Date;
  score: number;
  /** Documents only: which part matched (0-based) — `content` is then THAT part's text. */
  chunkIndex?: number;
};

/** One matching piece of an uploaded document. */
interface ChunkHit {
  noteId: string;
  index: number;
  text: string;
  score: number;
}

/** Name of the Atlas vector search index on the notes collection. */
const VECTOR_INDEX = 'notes_vector_index';

/** Same kind of index, on the chunks of uploaded documents. */
const CHUNK_VECTOR_INDEX = 'note_chunks_vector_index';

/** Keyword (Atlas Search) indexes — exact words, English stemming + stop words. */
// (v2 = custom analyzer below; bump the name when the analyzer changes → a fresh index is built)
const KEYWORD_INDEX = 'notes_keyword_index_v2';
const CHUNK_KEYWORD_INDEX = 'note_chunks_keyword_index_v2';

/**
 * Words that carry no meaning in a QUESTION. Lucene's English list misses many of them
 * ("what", "my", "how"…), and then "what are MY skills" matches every note containing "my".
 */
const STOP_WORDS = [
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'been',
  'but',
  'by',
  'can',
  'could',
  'did',
  'do',
  'does',
  'for',
  'from',
  'had',
  'has',
  'have',
  'how',
  'i',
  'if',
  'in',
  'into',
  'is',
  'it',
  'its',
  'me',
  'my',
  'mine',
  'no',
  'not',
  'of',
  'on',
  'or',
  'our',
  'please',
  'should',
  'so',
  'tell',
  'that',
  'the',
  'their',
  'them',
  'then',
  'there',
  'these',
  'they',
  'this',
  'to',
  'was',
  'we',
  'were',
  'what',
  'when',
  'where',
  'which',
  'who',
  'whom',
  'why',
  'will',
  'with',
  'would',
  'you',
  'your',
];

/** lowercase → drop STOP_WORDS → stem ("skills" → "skill", "covered" → "cover") */
const KEYWORD_ANALYZER = {
  name: 'englishQuestions',
  tokenizer: { type: 'standard' },
  tokenFilters: [
    { type: 'lowercase' },
    { type: 'stopword', tokens: STOP_WORDS },
    { type: 'porterStemming' },
  ],
};

/** Max characters per document chunk (~ a few paragraphs). */
const CHUNK_MAX_CHARS = 1000;

/**
 * Below this score a note is "not really related" — don't show it.
 * Mongo's score = (1 + cosine) / 2, so 0.8 here ≈ 0.6 cosine. Tune it with real notes.
 */
const MIN_SCORE = 0.8;

/**
 * 🧠 YOUR PART — Reciprocal Rank Fusion.
 * Merges ranked lists (best first) by POSITION, not by score:
 *   rrf(item) = Σ over lists  1 / (RRF_K + rank)      rank = 1 for first place
 * Items in BOTH lists add up → rise to the top. Returns the top `limit`,
 * each with `score` = its RRF score.
 */
const RRF_K = 60;
export function rrfMerge(lists: SearchHit[][], limit: number): SearchHit[] {
  // TODO 1: const totals = new Map<string, { hit: SearchHit; score: number }>();
  //         (key = String(hit._id) — the SAME note can be in both lists)
  //
  const totals = new Map<string, { hit: SearchHit; score: number }>();

  // TODO 2: for each list, for each (hit, i) in it:
  //           rank = i + 1
  //           add 1 / (RRF_K + rank) to that note's total
  //           (first time you see a note → store { hit, score: 0 } first)
  //
  for (const list of lists) {
    for (let i = 0; i < list.length; i++) {
      const hit = list[i];
      const rank = i + 1;
      const key = String(hit._id);
      if (!totals.has(key)) {
        totals.set(key, { hit, score: 0 });
      }
      totals.get(key)!.score += 1 / (RRF_K + rank);
    }
  }
  // TODO 3: return the totals sorted by score (highest first), top `limit`,
  //         mapped to { ...hit, score }
  return [...totals.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ hit, score }) => ({ ...hit, score }));
}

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
    private readonly ocr: OcrService,
    private readonly files: FileStorageService,
    private readonly transcription: TranscriptionService,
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
    // Keyword indexes for hybrid search
    await this.ensureKeywordIndex(this.noteModel.collection, KEYWORD_INDEX, {
      title: { type: 'string' },
      content: { type: 'string' },
      userId: { type: 'token' }, // token = exact value, used for the 🔒 user filter
    });
    await this.ensureKeywordIndex(
      this.chunkModel.collection,
      CHUNK_KEYWORD_INDEX,
      { text: { type: 'string' }, userId: { type: 'token' } },
    );
  }

  /** Atlas Search (keyword) index with our analyzer: "skills"≈"skill", drops "what/are/my". */
  private async ensureKeywordIndex(
    col: Collection,
    name: string,
    fields: Record<string, { type: string }>,
  ) {
    try {
      const existing = await col.listSearchIndexes(name).toArray();
      if (existing.length > 0) {
        this.logger.log(`Keyword index "${name}" already exists.`);
        return;
      }
      await col.createSearchIndex({
        name,
        type: 'search',
        definition: {
          analyzer: KEYWORD_ANALYZER.name,
          searchAnalyzer: KEYWORD_ANALYZER.name,
          analyzers: [KEYWORD_ANALYZER],
          mappings: { dynamic: false, fields },
        },
      });
      this.logger.log(`Created keyword index "${name}".`);
    } catch (error) {
      this.logger.warn(
        `Could not ensure keyword index "${name}": ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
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
  /**
   * HYBRID search: meaning (vector) + exact words (keyword), merged with RRF.
   */
  async search(userId: string, q: string, limit: number) {
    // 1) The QUESTION gets a report card ONCE — used for notes AND document chunks.
    //    AI errors bubble up → AiErrorFilter → 429/503.
    const [queryVector] = await this.embeddings.embed([q]);

    // 2) Four searches at the same time (Promise.all = in parallel)
    const [vecNotes, vecChunks, kwNotes, kwChunks] = await Promise.all([
      this.searchNoteVectors(userId, queryVector, limit),
      this.searchChunks(userId, queryVector, limit),
      this.searchNoteKeywords(userId, q, limit),
      this.searchChunkKeywords(userId, q, limit),
    ]);

    // 3) Two RANKED lists (best first), each mixing notes + documents (best part per doc).
    //    Vector list keeps the MIN_SCORE cut-off; the keyword list only has items that
    //    CONTAIN the words, so it needs no cut-off.
    const vectorList = [
      ...vecNotes.filter((r) => r.score >= MIN_SCORE),
      ...(await this.chunkHitsToNotes(
        userId,
        vecChunks.filter((c) => c.score >= MIN_SCORE),
      )),
    ].sort((a, b) => b.score - a.score);

    const keywordList = [
      ...kwNotes,
      ...(await this.chunkHitsToNotes(userId, kwChunks)),
    ].sort((a, b) => b.score - a.score);

    // 4) Merge the two lists by RANK (their scores are on different scales)
    return { items: rrfMerge([vectorList, keywordList], limit) };
  }

  /** Keyword search on whole notes (title + content). */
  private searchNoteKeywords(userId: string, q: string, limit: number) {
    return this.noteModel.aggregate<SearchHit>([
      {
        $search: {
          index: KEYWORD_INDEX,
          compound: {
            must: [{ text: { query: q, path: ['title', 'content'] } }],
            filter: [{ equals: { path: 'userId', value: userId } }], // 🔒
          },
        },
      },
      // uploaded documents are searched through their CHUNKS (below) — skip the
      // whole-document note here, or RAG would get the entire file as one source
      { $match: { source: { $exists: false } } },
      { $limit: limit },
      {
        $project: {
          title: 1,
          content: 1,
          tags: 1,
          pinned: 1,
          source: 1,
          createdAt: 1,
          updatedAt: 1,
          score: { $meta: 'searchScore' },
        },
      },
    ]);
  }

  /** Keyword search inside document chunks. */
  private searchChunkKeywords(userId: string, q: string, limit: number) {
    return this.chunkModel.aggregate<ChunkHit>([
      {
        $search: {
          index: CHUNK_KEYWORD_INDEX,
          compound: {
            must: [{ text: { query: q, path: 'text' } }],
            filter: [{ equals: { path: 'userId', value: userId } }], // 🔒
          },
        },
      },
      { $limit: limit * 3 }, // one chunk per document survives the merge → fetch extra
      {
        $project: {
          noteId: 1,
          index: 1,
          text: 1,
          score: { $meta: 'searchScore' },
        },
      },
    ]);
  }

  /** Your L2 search on whole notes (unchanged, just moved into its own method). */
  private searchNoteVectors(
    userId: string,
    queryVector: number[],
    limit: number,
  ) {
    return this.noteModel.aggregate<SearchHit>([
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
  }

  /**
   * 🧠 YOUR PART — search inside uploaded documents.
   * Same $vectorSearch as your notes search, but on the CHUNKS collection.
   */
  private async searchChunks(
    userId: string,
    queryVector: number[],
    limit: number,
  ): Promise<ChunkHit[]> {
    // limit * 3: the merge keeps ONE chunk per document, so fetch extra chunks
    // (the 3 best might all be parts of the same document)
    return this.chunkModel.aggregate<ChunkHit>([
      {
        $vectorSearch: {
          index: CHUNK_VECTOR_INDEX,
          path: 'embedding',
          queryVector,
          numCandidates: limit * 30,
          limit: limit * 3,
          filter: { userId },
        },
      },
      {
        $project: {
          noteId: 1,
          index: 1,
          text: 1,
          score: { $meta: 'vectorSearchScore' },
        },
      },
    ]);
  }

  /** Best chunk per document → a SearchHit that looks like a note (content = that part). */
  private async chunkHitsToNotes(
    userId: string,
    hits: ChunkHit[],
  ): Promise<SearchHit[]> {
    const best = new Map<string, ChunkHit>();
    for (const h of hits) {
      const current = best.get(h.noteId);
      if (!current || h.score > current.score) best.set(h.noteId, h);
    }
    if (best.size === 0) return [];

    const notes = await this.noteModel
      .find({ userId, _id: { $in: [...best.keys()] } }) // 🔒 userId again: never trust ids alone
      .select('title tags pinned source createdAt updatedAt')
      .lean<Omit<SearchHit, 'content' | 'score' | 'chunkIndex'>[]>();

    return notes.map((n) => {
      const hit = best.get(String(n._id))!;
      return {
        ...n,
        content: hit.text,
        score: hit.score,
        chunkIndex: hit.index,
      };
    });
  }

  async remove(userId: string, id: string) {
    const note = await this.noteModel
      .findOneAndDelete({ _id: id, userId })
      .lean();
    if (!note) throw new NotFoundException('Note not found');
    // a deleted document must not stay searchable through its chunks
    await this.chunkModel.deleteMany({ userId, noteId: id });
    // …and its original file goes too
    if (note.source?.fileId)
      await this.files.remove(userId, note.source.fileId);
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
    // 400/413/422 with a clear message if unreadable; images + scanned PDFs → OCR (AI)
    const { text, ocr } = await extractText(file, (f) => this.ocr.readText(f));

    return this.saveWithOriginal(userId, file.buffer, {
      title: titleFromFileName(file.originalname),
      content: text,
      tags: ['document'],
      source: {
        kind: 'file',
        fileName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        ...(ocr ? { ocr: true } : {}),
      },
    });
  }

  /**
   * 🎤 Voice note: audio → transcript + title (AI) → a note, searchable like any document.
   * The recording itself is kept so you can listen to it again.
   */
  async createVoiceNote(
    userId: string,
    audio: UploadedFileLike,
    language?: string,
  ) {
    const type = audioTypeOf(audio.mimetype);
    if (!type) {
      throw new BadRequestException(
        'Unsupported audio format. Record again or upload webm, m4a, ogg, mp3 or wav.',
      );
    }

    const { title, transcript } = await this.transcription.transcribe({
      buffer: audio.buffer,
      mimeType: type.mimeType,
      language,
    });
    if (!transcript) {
      throw new UnprocessableEntityException(
        "I couldn't hear any speech in that recording. Try again a bit closer to the mic.",
      );
    }

    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' '); // 2026-12-09 16:20
    return this.saveWithOriginal(userId, audio.buffer, {
      title: title || `Voice note ${stamp}`,
      content: transcript,
      tags: ['voice'],
      source: {
        kind: 'voice',
        fileName: `Voice note ${stamp.replace(':', '-')}${type.ext}`,
        mimeType: type.mimeType,
        size: audio.size,
      },
    });
  }

  /**
   * Shared by documents and voice notes: keep the ORIGINAL → create the note → chunks.
   * If the note can't be created, the stored file is removed again (no orphans).
   */
  private async saveWithOriginal(
    userId: string,
    buffer: Buffer,
    data: {
      title: string;
      content: string;
      tags: string[];
      source: Omit<FileSource, 'fileId'>;
    },
  ) {
    const fileId = await this.files.save(userId, data.source.fileName, buffer);

    let note: NoteDocument;
    try {
      note = await this.noteModel.create({
        userId,
        ...data,
        source: { ...data.source, fileId },
      });
    } catch (error) {
      await this.files.remove(userId, fileId);
      throw error;
    }

    const result = await this.replaceChunks(
      userId,
      note._id.toString(),
      data.content,
    );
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

  /** The original uploaded file of MY document → stream + headers info. */
  async getOriginalFile(userId: string, id: string) {
    const note = await this.noteModel.findOne({ _id: id, userId }).lean();
    if (!note) throw new NotFoundException('Note not found');
    if (!note.source?.fileId) {
      throw new NotFoundException(
        'The original file was not kept (uploaded before originals were stored).',
      );
    }
    const { stream, length } = await this.files.open(
      userId,
      note.source.fileId,
    );
    return {
      stream,
      length,
      fileName: note.source.fileName,
      contentType: safeContentType(note.source.fileName),
    };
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
      // free tier = 100 texts/minute → big documents hit 429; wait and retry instead of failing
      const vectors = await withAiRetry(() => this.embeddings.embed(batch), {
        label: `document ${noteId} batch ${i / BATCH_SIZE + 1}/${Math.ceil(pieces.length / BATCH_SIZE)}`,
      }); // vectors[j] belongs to batch[j]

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
