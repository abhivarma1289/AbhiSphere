import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CHAT_PROVIDER, type ChatProvider } from './providers/chat-provider';
import { GeminiChatProvider } from './providers/gemini-chat.provider';
import { AiService } from './ai.service';
import { AiController } from './ai.controller';
import { AiErrorFilter } from './ai-error.filter';
import { APP_FILTER } from '@nestjs/core';
/**
 * Factory: Nest calls this ONCE at startup.
 * It reads .env, decides which adapter to build, and returns it.
 * Whatever it returns is stored under the CHAT_PROVIDER token.
 */
function createChatProvider(config: ConfigService): ChatProvider {
  const providerName = config.get<string>('AI_CHAT_PROVIDER', 'gemini');
  const model = config.get<string>('AI_CHAT_MODEL', 'gemini-3.5-flash-lite');

  switch (providerName) {
    case 'gemini': {
      const apiKey = config.get<string>('GEMINI_API_KEY');
      if (!apiKey) {
        throw new Error('GEMINI_API_KEY is missing from environment variables');
      }
      return new GeminiChatProvider(apiKey, model);
    }

    default:
      throw new Error(`Unknown AI_CHAT_PROVIDER: ${providerName}`);
  }
}

@Module({
  providers: [
    {
      provide: CHAT_PROVIDER,
      useFactory: createChatProvider,
      inject: [ConfigService],
    },
    {
      provide: APP_FILTER,
      useClass: AiErrorFilter,
    },
    AiService,
  ],
  exports: [CHAT_PROVIDER, AiService],
  controllers: [AiController],
})
export class AiModule {}
