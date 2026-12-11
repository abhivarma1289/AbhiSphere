import { ApiError, GoogleGenAI } from '@google/genai';
import type { Content, GenerateContentConfig } from '@google/genai';
import {
  AiError,
  type AiErrorKind,
  type ChatMessage,
  type ChatProvider,
  type ChatRequest,
  type ChatResult,
} from './chat-provider';

/**
 * Adapter: translates OUR ChatRequest/ChatResult <-> Gemini's format.
 * This is the ONLY file in the app that knows about @google/genai.
 */
export class GeminiChatProvider implements ChatProvider {
  readonly name = 'gemini';
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model: string, // e.g. "gemini-3.5-flash-lite"
  ) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async generate(request: ChatRequest): Promise<ChatResult> {
    try {
      const response = await this.client.models.generateContent({
        model: this.model,
        contents: toGeminiContents(request.messages),
        config: toGeminiConfig(request),
      });
      const text = response.text ?? '';
      const tokenUsage = {
        inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
        outputTokens:
          (response.usageMetadata?.candidatesTokenCount ?? 0) +
          (response.usageMetadata?.thoughtsTokenCount ?? 0),
      };
      const model = response.modelVersion ?? this.model;

      return { text, tokenUsage, model };
    } catch (error) {
      throw toAiError(error);
    }
  }

  async *stream(request: ChatRequest): AsyncIterable<string> {
    try {
      const stream = await this.client.models.generateContentStream({
        model: this.model,
        contents: toGeminiContents(request.messages),
        config: toGeminiConfig(request),
      });
      for await (const chunk of stream) {
        if (chunk.text) {
          yield chunk.text;
        }
      }
    } catch (error) {
      throw toAiError(error);
    }
  }
}

// ---------- translation helpers ----------

/** Our messages → Gemini contents. */
function toGeminiContents(messages: ChatMessage[]): Content[] {
  return messages.map((m) => {
    const role = m.role === 'user' ? 'user' : 'model';
    // files first ("the photo"), then the text ("the instruction") — playground 12
    const fileParts = (m.attachments ?? []).map((a) => ({
      inlineData: { mimeType: a.mimeType, data: a.data.toString('base64') },
    }));
    return { role, parts: [...fileParts, { text: m.content }] };
  });
}

/** Our request options → Gemini config. */
function toGeminiConfig(request: ChatRequest): GenerateContentConfig {
  return {
    ...(request.system ? { systemInstruction: request.system } : {}),
    temperature: request.temperature,
    maxOutputTokens: request.maxOutputTokens,
    ...(request.responseJsonSchema
      ? {
          responseMimeType: 'application/json',
          responseJsonSchema: request.responseJsonSchema,
        }
      : {}),
  };
}

/** Any error → our AiError. */
export function toAiError(error: unknown): AiError {
  if (error instanceof ApiError) {
    let kind: AiErrorKind;
    if (error.status >= 500) return new AiError('unavailable', error.message);
    if (error.message.includes('API_KEY_INVALID')) {
      return new AiError('auth', error.message);
    }

    switch (error.status) {
      case 402:
        kind = 'quota';
        break;
      case 429:
        kind = 'rate_limit';
        break;
      case 503:
        kind = 'unavailable';
        break;
      case 401:
      case 403:
        kind = 'auth';
        break;
      case 400:
        kind = 'invalid_request';
        break;
      default:
        kind = 'unknown';
    }
    return new AiError(kind, error.message);
  }

  // Not an ApiError → unknown
  const kind: AiErrorKind = 'unknown';
  return new AiError(kind, String(error));
}
