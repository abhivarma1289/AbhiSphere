import { Inject, Injectable } from '@nestjs/common';
import { CHAT_PROVIDER, type ChatProvider } from './providers/chat-provider';
import {
  buildPrompt,
  type Operation,
  type Tone,
} from './prompts/transform.prompt';

export interface TransformResult {
  text: string;
  model: string;
  TokenUsage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

/**
 * Our app's AI logic. It knows prompts and operations,
 * but NOT which vendor answers — it only sees the ChatProvider interface.
 */
@Injectable()
export class AiService {
  constructor(@Inject(CHAT_PROVIDER) private readonly chat: ChatProvider) {}

  async transform(
    operation: Operation,
    text: string,
    options: { tone?: Tone; language?: string } = {},
  ): Promise<TransformResult> {
    const prompt = buildPrompt(operation, text, options);

    const chatResult = await this.chat.generate({
      system: prompt.system,
      messages: [{ role: 'user', content: prompt.user }],
    });

    return {
      text: chatResult.text,
      model: chatResult.model,
      TokenUsage: {
        promptTokens: chatResult.tokenUsage.inputTokens,
        completionTokens: chatResult.tokenUsage.outputTokens,
        totalTokens:
          chatResult.tokenUsage.inputTokens +
          chatResult.tokenUsage.outputTokens,
      },
    };
  }

  transformStream(
    operation: Operation,
    text: string,
    options: { tone?: Tone; language?: string } = {},
  ): AsyncIterable<string> {
    // TODO 1: build the prompt (same as transform)
    const prompt = buildPrompt(operation, text, options);

    // TODO 2: return this.chat.stream({ ...same request shape as generate... })
    return this.chat.stream({
      system: prompt.system,
      messages: [{ role: 'user', content: prompt.user }],
    });
  }
}
