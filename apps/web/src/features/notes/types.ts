export interface Note {
  _id: string;
  title: string;
  content: string;
  tags: string[];
  pinned: boolean;
  /** Only for uploaded documents (PDF, DOCX, TXT, MD). */
  source?: {
    kind: "file" | "voice";
    fileName: string;
    mimeType: string;
    size: number;
    /** the stored ORIGINAL file (missing = uploaded before originals were kept) */
    fileId?: string;
    /** true = text was read from an image/scan by AI (OCR) */
    ocr?: boolean;
  };
  /** ✅ set → this note is also a task (Wave 2 "One Vault") */
  todo?: Todo;
  /** For documents: set when ALL chunks are indexed. Missing → not searchable yet. */
  embeddingModel?: string;
  createdAt: string;
  updatedAt: string;
}

export type TodoPriority = "low" | "medium" | "high";

/**
 * 🔔 Reminder settings of a task (N13). Missing = just "at the due time".
 * Stored now — notifications start arriving in Wave 5 (scheduler + push).
 */
export interface Remind {
  atDue: boolean;
  /** minutes before the due time: 10 · 30 · 60 · 1440 */
  before: number[];
  /** repeat every N minutes… */
  everyMin?: number;
  /** …until ticked off ("done") or until the due time ("due") */
  until?: "done" | "due";
  /** extra exact times (ISO) */
  custom: string[];
}

export interface Todo {
  done: boolean;
  dueAt?: string;
  doneAt?: string;
  priority: TodoPriority;
  remind?: Remind;
}

/** What we send to change the to-do part. `dueAt: null` = remove the due time. */
export interface TodoInput {
  done?: boolean;
  dueAt?: string | null;
  priority?: TodoPriority;
  /** null = back to the default (at the due time) */
  remind?: Remind | null;
}

export interface NoteInput {
  title: string;
  content?: string;
  tags?: string[];
  pinned?: boolean;
  /** null = turn a task back into a plain note */
  todo?: TodoInput | null;
}

export type VaultType = "note" | "task" | "voice" | "document";

export interface Paginated<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

/** A semantic-search result: the note + how close it was to the question (0–1). */
export interface SearchHit extends Note {
  score: number;
  /** Documents: which part matched (0-based). `content` is then ONLY that part. */
  chunkIndex?: number;
}
