// Our own types — no vendor names anywhere in this file.

export type ChatRole = 'user' | 'assistant';

/** A file sent WITH a message (multimodal) — e.g. a scanned page or a photo. */
export interface ChatAttachment {
  mimeType: string; // "image/png", "application/pdf", …
  data: Buffer; // raw bytes — each adapter encodes them the way its API wants
}

export interface ChatMessage {
  role: ChatRole;
  content: string;
  attachments?: ChatAttachment[];
}

export interface ChatRequest {
  system?: string; // the system instruction
  messages: ChatMessage[]; // the conversation
  temperature?: number;
  maxOutputTokens?: number;
  responseJsonSchema?: Record<string, unknown>;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface ChatResult {
  text: string;
  tokenUsage: TokenUsage;
  model: string;
}

export interface ChatProvider {
  readonly name: string; // e.g. "gemini"
  generate(request: ChatRequest): Promise<ChatResult>;
  stream(request: ChatRequest): AsyncIterable<string>;
}

export type AiErrorKind =
  | 'rate_limit'
  | 'quota' // 402: the AI account's credits/billing need attention (not a "try again in a minute")
  | 'unavailable'
  | 'auth'
  | 'invalid_request'
  | 'unknown';

export class AiError extends Error {
  constructor(
    public readonly kind: AiErrorKind,
    message: string,
  ) {
    super(message);
  }
}

// The DI token NestJS uses to look up "whichever provider is configured"
export const CHAT_PROVIDER = Symbol('CHAT_PROVIDER');
