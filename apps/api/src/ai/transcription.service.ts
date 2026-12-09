import { Inject, Injectable } from '@nestjs/common';
import {
  AiError,
  CHAT_PROVIDER,
  type ChatProvider,
} from './providers/chat-provider';
import { withAiRetry } from './retry';

/** Speech language names for the prompt (the web sends BCP-47 codes like "te-IN"). */
const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  te: 'Telugu',
  hi: 'Hindi',
  ta: 'Tamil',
};

/** Structured output (L1): the model MUST answer with exactly this JSON shape. */
const TRANSCRIPT_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description:
        'A short title (3-8 words) for the note, in the spoken language.',
    },
    transcript: {
      type: 'string',
      description:
        'Everything that was said, word for word. Empty if no speech.',
    },
  },
  required: ['title', 'transcript'],
};

function buildPrompt(language?: string): string {
  const name = language ? LANGUAGE_NAMES[language.slice(0, 2)] : undefined;
  return `You are transcribing a personal voice note.
Rules:
- Write down EVERYTHING that is said, word for word. Do not summarize or add anything.
- Light cleanup only: add punctuation and paragraphs, drop filler sounds ("um", "uh").
- Use each language's NATIVE script: Hindi in Devanagari, Telugu in Telugu script, Tamil in Tamil script.
  English words stay in English letters. Mixed speech stays mixed. Never romanize.
- Write the title in the same language and script as most of the speech.
- If something is unclear, write [unclear] — never guess.
- If there is no speech at all, return an empty transcript and title "".
${name ? `- The speaker usually speaks ${name}.\n` : ''}- Also give a short title (3-8 words) that says what the note is about.`;
}

export interface Transcript {
  title: string;
  transcript: string;
}

/**
 * Speech → text (STT) with the configured chat model: it is multimodal,
 * so it can "listen" to audio the same way OcrService "looks" at images.
 */
@Injectable()
export class TranscriptionService {
  constructor(@Inject(CHAT_PROVIDER) private readonly chat: ChatProvider) {}

  async transcribe(audio: {
    buffer: Buffer;
    mimeType: string;
    language?: string;
  }): Promise<Transcript> {
    const result = await withAiRetry(
      () =>
        this.chat.generate({
          messages: [
            {
              role: 'user',
              content: buildPrompt(audio.language),
              attachments: [{ mimeType: audio.mimeType, data: audio.buffer }],
            },
          ],
          temperature: 0, // a transcript, not a story
          responseJsonSchema: TRANSCRIPT_SCHEMA,
        }),
      { label: 'transcribe', retries: 2, maxDelayMs: 30_000 },
    );

    let parsed: Partial<Transcript>;
    try {
      parsed = JSON.parse(result.text) as Partial<Transcript>;
    } catch {
      throw new AiError('unknown', 'Transcription was not valid JSON');
    }
    return {
      title: String(parsed.title ?? '')
        .trim()
        .slice(0, 160),
      transcript: String(parsed.transcript ?? '').trim(),
    };
  }
}
