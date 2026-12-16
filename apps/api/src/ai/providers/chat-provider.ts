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
  /** assistant only: "please run these tools for me" (tool calling, L4) */
  toolCalls?: ToolCall[];
  /** user only: what OUR code answered to those tool calls */
  toolResults?: ToolResult[];
}

// ─────────────── 🛠️ Tool calling (L4) ───────────────

/** A tool the AI MAY ask us to run. `parameters` = a JSON Schema for its arguments. */
export interface ToolDefinition {
  name: string; // e.g. "list_tasks"
  description: string; // the AI reads this to decide WHEN to use the tool
  parameters: Record<string, unknown>;
}

/** The AI's request: "run list_tasks with { status: 'open' }". */
export interface ToolCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
  /** opaque provider data that must travel back with the call (Gemini 3: thought signature) */
  signature?: string;
}

/** Our answer to one ToolCall — sent back so the AI can write the final reply. */
export interface ToolResult {
  id?: string;
  name: string;
  result: unknown;
}

/** What a tool-aware stream yields: reply text, or a tool call to run. */
export type ChatStreamEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; call: ToolCall };

export interface ChatRequest {
  system?: string; // the system instruction
  messages: ChatMessage[]; // the conversation
  temperature?: number;
  maxOutputTokens?: number;
  responseJsonSchema?: Record<string, unknown>;
  tools?: ToolDefinition[]; // tools the AI may call this turn
  /** 'minimal' = answer fast, (almost) no thinking — for simple jobs like transcripts */
  thinking?: 'minimal';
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
  /** Like stream(), but also yields the tool calls the AI makes (L4). */
  streamEvents(request: ChatRequest): AsyncIterable<ChatStreamEvent>;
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
