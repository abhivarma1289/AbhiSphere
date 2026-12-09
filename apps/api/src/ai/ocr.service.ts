import { Inject, Injectable } from '@nestjs/common';
import { CHAT_PROVIDER, type ChatProvider } from './providers/chat-provider';
import { withAiRetry } from './retry';

/** Strict rules = a photocopier, not a writer (playground 12). */
const OCR_PROMPT = `Extract ALL the text from this document.
Rules:
- Copy it EXACTLY as written: same words, numbers, spelling and line breaks.
- Do NOT summarize, explain, translate or correct anything.
- Do NOT add any intro like "Here is the text:".
- If a part is unreadable, write [unreadable] — never guess.
- If there is no text at all, reply with exactly: NO_TEXT`;

/**
 * OCR = reading text from a picture (scanned PDF, phone photo).
 * Uses the configured chat model — it is multimodal, so it can "see" the file.
 */
@Injectable()
export class OcrService {
  constructor(@Inject(CHAT_PROVIDER) private readonly chat: ChatProvider) {}

  /** Returns the text in the file, or '' if there is none. Throws AiError (429…) on AI failure. */
  async readText(file: { buffer: Buffer; mimeType: string }): Promise<string> {
    const result = await withAiRetry(
      () =>
        this.chat.generate({
          messages: [
            {
              role: 'user',
              content: OCR_PROMPT,
              attachments: [{ mimeType: file.mimeType, data: file.buffer }],
            },
          ],
          temperature: 0, // a copy, not a story
        }),
      { label: 'ocr', retries: 2, maxDelayMs: 30_000 },
    );
    const text = result.text.trim();
    return text === 'NO_TEXT' ? '' : text;
  }
}
