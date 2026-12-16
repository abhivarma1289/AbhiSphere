// Our own embedding interface — no vendor names here (same idea as chat-provider.ts).

export interface EmbeddingProvider {
  readonly name: string; // e.g. "gemini"
  readonly model: string; // e.g. "gemini-embedding-2" — store it with each vector!
  readonly dimensions: number; // e.g. 768 — must match the vector index

  /**
   * Turns texts into vectors. Returns ONE vector per input text, in the SAME order:
   *   embed(["a", "b"]) → [vectorForA, vectorForB]
   */
  embed(texts: string[]): Promise<number[][]>;
}

// DI token — the same trick as CHAT_PROVIDER (interfaces vanish at runtime)
export const EMBEDDING_PROVIDER = Symbol('EMBEDDING_PROVIDER');
