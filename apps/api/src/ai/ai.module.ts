import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CHAT_PROVIDER, type ChatProvider } from './providers/chat-provider';
import { GeminiChatProvider } from './providers/gemini-chat.provider';
import { AiService } from './ai.service';
import { OcrService } from './ocr.service';
import { TranscriptionService } from './transcription.service';
import { TaskExtractionService } from './task-extraction.service';
import { AiController } from './ai.controller';
import { AiErrorFilter } from './ai-error.filter';
import { APP_FILTER } from '@nestjs/core';
import { GeminiEmbeddingProvider } from './providers/gemini-embedding.provider';
import {
  EMBEDDING_PROVIDER,
  type EmbeddingProvider,
} from './providers/embedding-provider';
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

function createEmbeddingsProvider(config: ConfigService): EmbeddingProvider {
  const providerName = config.get<string>('AI_EMBEDDINGS_PROVIDER', 'gemini');
  const model = config.get<string>('AI_EMBEDDINGS_MODEL', 'gemini-embedding-2');
  const dimensions = Number(
    config.get<string>('AI_EMBEDDINGS_DIMENSIONS', '768'),
  );
  if (!Number.isInteger(dimensions) || dimensions <= 0) {
    throw new Error(`AI_EMBEDDINGS_DIMENSIONS must be a positive integer`);
  }

  switch (providerName) {
    case 'gemini': {
      const apiKey = config.get<string>('GEMINI_API_KEY');
      if (!apiKey) {
        throw new Error('GEMINI_API_KEY is missing from environment variables');
      }
      return new GeminiEmbeddingProvider(apiKey, model, dimensions);
    }

    default:
      throw new Error(`Unknown AI_EMBEDDINGS_PROVIDER: ${providerName}`);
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
      provide: EMBEDDING_PROVIDER,
      useFactory: createEmbeddingsProvider,
      inject: [ConfigService],
    },
    {
      provide: APP_FILTER,
      useClass: AiErrorFilter,
    },
    AiService,
    OcrService,
    TranscriptionService,
    TaskExtractionService,
  ],
  exports: [
    CHAT_PROVIDER,
    EMBEDDING_PROVIDER,
    AiService,
    OcrService,
    TranscriptionService,
    TaskExtractionService,
  ],
  controllers: [AiController],
})
export class AiModule {}
