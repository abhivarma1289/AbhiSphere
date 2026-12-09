import { getIdToken } from "../../lib/authToken";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080";

export interface TransformInput {
  operation: string;
  text: string;
  tone?: string;
  language?: string;
}

/** The page passes these in; this code calls them as things happen. */
export interface StreamHandlers {
  onChunk: (text: string) => void; // a new piece arrived → page appends it
  onDone: () => void; // server sent `event: done`
  onError: (message: string) => void; // any failure, as a user-friendly message
  onMeta?: (data: Record<string, unknown>) => void; // optional `event: meta` (chat sends its id)
  onEvent?: (name: string, data: Record<string, unknown>) => void; // any other event (e.g. `sources`)
}

/**
 * POST /ai/transform/stream and read the SSE response piece by piece.
 * `signal` comes from an AbortController in the page — the Stop button calls abort().
 */
export function streamTransform(
  input: TransformInput,
  handlers: StreamHandlers,
  signal: AbortSignal,
): Promise<void> {
  return streamSse("/ai/transform/stream", input, handlers, signal);
}

/**
 * Generic: POST `body` to an SSE endpoint and dispatch its events to `handlers`.
 * Used by the AI tools (transform) and by the chat.
 */
export async function streamSse(
  path: string,
  body: unknown,
  handlers: StreamHandlers,
  signal: AbortSignal,
): Promise<void> {
  const token = await getIdToken();

  try {
    // 1. Send the request. `signal` lets the Stop button cancel it.
    const res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      signal,
    });

    // 2. Failure BEFORE the stream started (400 validation, 401 login…).
    //    Body is normal JSON; `message` is a string OR an array (validation).
    if (!res.ok) {
      handlers.onError(await readErrorMessage(res));
      return;
    }

    // 3. Read the body as a stream of bytes.
    const reader = res.body!.getReader();
    const decoder = new TextDecoder(); // bytes → text
    let buffer = ""; // text received but not yet processed

    // 4. Read loop: one read() is NOT one event — it can be half an event, or several.
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = processCompleteEvents(buffer, handlers); // keep only the unfinished tail
    }

    // 5. Stream ended: flush the decoder and process anything left.
    buffer += decoder.decode();
    processCompleteEvents(buffer + "\n\n", handlers);
  } catch (error) {
    // Stop button → fetch/read throws AbortError. User asked for it: not a failure.
    if (error instanceof Error && error.name === "AbortError") return;
    handlers.onError("Network error or server is down.");
  }
}

/**
 * Handles every COMPLETE event in `buffer` (events end with a blank line "\n\n")
 * and RETURNS the incomplete tail, so the caller can keep it for the next read.
 */
function processCompleteEvents(buffer: string, handlers: StreamHandlers): string {
  const parts = buffer.split("\n\n");
  const tail = parts.pop() ?? ""; // last part may be incomplete
  for (const part of parts) {
    if (part.trim()) handleEvent(part, handlers);
  }
  return tail;
}

/**
 * Parses ONE complete event, e.g.  "event: chunk\ndata: {\"text\":\"Hello\"}"
 * and calls the matching handler.
 */
function handleEvent(raw: string, handlers: StreamHandlers): void {
  let eventName = "message"; // SSE default when no `event:` line
  let dataText = "";

  for (const line of raw.split("\n")) {
    if (line.startsWith("event: ")) eventName = line.slice("event: ".length);
    else if (line.startsWith("data: ")) dataText = line.slice("data: ".length);
  }

  let data: { text?: string; message?: string } & Record<string, unknown>;
  try {
    data = JSON.parse(dataText || "{}");
  } catch {
    return; // malformed event — ignore it rather than crash the stream
  }

  switch (eventName) {
    case "meta":
      handlers.onMeta?.(data);
      break;
    case "chunk":
      if (data.text) handlers.onChunk(data.text);
      break;
    case "done":
      handlers.onDone();
      break;
    case "error": // MID-stream failure (e.g. Gemini 429) — status was already 200
      handlers.onError(data.message ?? "Something went wrong.");
      break;
    default:
      handlers.onEvent?.(eventName, data);
  }
}

/** Turns an error response body into one readable message. */
async function readErrorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (Array.isArray(body.message)) return body.message.join(", ");
    if (typeof body.message === "string") return body.message;
  } catch {
    // body wasn't JSON (e.g. a proxy's HTML error page)
  }
  return `Request failed (HTTP ${res.status}).`;
}
