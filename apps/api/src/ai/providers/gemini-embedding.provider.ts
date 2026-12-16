import { GoogleGenAI } from '@google/genai';
import { AiError } from './chat-provider';
import type { EmbeddingProvider } from './embedding-provider';
import { toAiError } from './gemini-chat.provider';

/**
 * Adapter: our EmbeddingProvider → Gemini's embedContent.
 */
export class GeminiEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'gemini';
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    readonly model: string, // e.g. "gemini-embedding-2"
    readonly dimensions: number, // e.g. 768
  ) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async embed(texts: string[]): Promise<number[][]> {
    // Nothing to embed → don't waste a request
    if (texts.length === 0) return [];

    try {
      const response = await this.client.models.embedContent({
        model: this.model,
        // one content object PER text — plain strings would be merged into ONE vector
        contents: texts.map((t) => ({ parts: [{ text: t }] })),
        config: { outputDimensionality: this.dimensions },
      });

      const vectors: number[][] = (response.embeddings ?? []).map(
        (e) => e.values ?? [],
      );

      // Safety checks: a missing or wrong-sized vector would silently break search later
      if (vectors.length !== texts.length) {
        throw new AiError(
          'unknown',
          `Expected ${texts.length} vectors, but got ${vectors.length}.`,
        );
      }
      for (let i = 0; i < vectors.length; i++) {
        if (vectors[i].length !== this.dimensions) {
          throw new AiError(
            'unknown',
            `Vector at index ${i} has length ${vectors[i].length}, expected ${this.dimensions}.`,
          );
        }
      }

      return vectors;
    } catch (error) {
      // Our own check failed → already an AiError, rethrow as-is (don't double-wrap)
      if (error instanceof AiError) throw error;
      // Gemini/network error → same classification as the chat adapter (429, 503, auth…)
      throw toAiError(error);
    }
  }
}
