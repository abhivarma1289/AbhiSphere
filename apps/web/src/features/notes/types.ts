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

export interface Todo {
  done: boolean;
  dueAt?: string;
  doneAt?: string;
  priority: TodoPriority;
}

/** What we send to change the to-do part. `dueAt: null` = remove the due time. */
export interface TodoInput {
  done?: boolean;
  dueAt?: string | null;
  priority?: TodoPriority;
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
