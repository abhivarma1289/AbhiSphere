import { ApiError, GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { Content, GenerateContentConfig, Part } from '@google/genai';
import {
  AiError,
  type AiErrorKind,
  type ChatMessage,
  type ChatProvider,
  type ChatRequest,
  type ChatResult,
  type ChatStreamEvent,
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

  /** Text pieces AND tool calls, in the order Gemini sends them. */
  async *streamEvents(request: ChatRequest): AsyncIterable<ChatStreamEvent> {
    try {
      const stream = await this.client.models.generateContentStream({
        model: this.model,
        contents: toGeminiContents(request.messages),
        config: toGeminiConfig(request),
      });
      for await (const chunk of stream) {
        for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
          if (part.functionCall?.name) {
            yield {
              type: 'tool_call',
              call: {
                id: part.functionCall.id,
                name: part.functionCall.name,
                args: part.functionCall.args ?? {},
                signature: part.thoughtSignature, // Gemini 3 needs it back unchanged
              },
            };
          } else if (part.text && !part.thought) {
            yield { type: 'text', text: part.text };
          }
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
    const parts: Part[] = [...fileParts];
    if (m.content || (!m.toolCalls?.length && !m.toolResults?.length)) {
      parts.push({ text: m.content });
    }
    // 🛠️ the AI's tool calls (sent back exactly, with their signature)…
    for (const call of m.toolCalls ?? []) {
      parts.push({
        functionCall: { id: call.id, name: call.name, args: call.args },
        ...(call.signature ? { thoughtSignature: call.signature } : {}),
      });
    }
    // …and our answers to them
    for (const r of m.toolResults ?? []) {
      parts.push({
        functionResponse: {
          id: r.id,
          name: r.name,
          response: { result: r.result },
        },
      });
    }
    return { role, parts };
  });
}

/** Our request options → Gemini config. */
function toGeminiConfig(request: ChatRequest): GenerateContentConfig {
  return {
    ...(request.system ? { systemInstruction: request.system } : {}),
    temperature: request.temperature,
    maxOutputTokens: request.maxOutputTokens,
    ...(request.thinking === 'minimal'
      ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } }
      : {}),
    ...(request.tools?.length
      ? {
          tools: [
            {
              functionDeclarations: request.tools.map((t) => ({
                name: t.name,
                description: t.description,
                parametersJsonSchema: t.parameters,
              })),
            },
          ],
        }
      : {}),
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
