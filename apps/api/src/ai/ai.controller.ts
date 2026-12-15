import { Throttle } from '@nestjs/throttler';
import {
  BadRequestException,
  Body,
  Controller,
  Logger,
  Post,
  Res,
  UnsupportedMediaTypeException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AiService } from './ai.service';
import { TaskExtractionService } from './task-extraction.service';
import { ExtractTasksDto } from './dto/extract-tasks.dto';
import { TransformDto } from './dto/transform.dto';
import { VoiceNoteDto } from '../notes/dto/voice-note.dto';
import { audioTypeOf } from '../notes/text-extraction';
import { TranscriptionService } from './transcription.service';

/** One voice-chat turn is a few seconds → 3 MB is plenty (≈ 3 min of phone audio). */
const MAX_UTTERANCE_BYTES = 3 * 1024 * 1024;
import { AiError } from './providers/chat-provider';
import { ERROR_MAP } from './ai-error.filter';

@ApiTags('ai')
@ApiBearerAuth('firebase')
// 🔒 AI calls cost quota → max 30 per minute per user
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller('ai')
export class AiController {
  private readonly logger = new Logger('AI');

  constructor(
    private readonly ai: AiService,
    private readonly tasks: TaskExtractionService,
    private readonly transcription: TranscriptionService,
  ) {}

  /**
   * 🎧 Voice chat: one short recording (field "audio") → { text }. Nothing is saved.
   * Our own recorder + Gemini hears a lone "hi" / "yes" that the phone's built-in recogniser drops.
   */
  @Post('transcribe')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        audio: { type: 'string', format: 'binary' },
        lang: { type: 'string', example: 'en-IN' },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('audio', {
      limits: { fileSize: MAX_UTTERANCE_BYTES, files: 1 },
    }),
  )
  async transcribe(
    @UploadedFile() audio: Express.Multer.File | undefined,
    @Body() body: VoiceNoteDto,
  ) {
    if (!audio?.size)
      throw new BadRequestException('Attach a recording in the "audio" field.');
    const type = audioTypeOf(audio.mimetype);
    if (!type)
      throw new UnsupportedMediaTypeException('Unsupported audio format.');
    const text = await this.transcription.transcribeUtterance({
      buffer: audio.buffer,
      mimeType: type.mimeType,
      language: body.lang,
    });
    return { text };
  }

  /** 🧠 Wave 3: any text → the tasks inside it (structured output). Nothing is saved here. */
  @Post('extract-tasks')
  async extractTasks(@Body() dto: ExtractTasksDto) {
    return { tasks: await this.tasks.extract(dto.text) };
  }

  @Post('transform')
  async transform(@Body() dto: TransformDto) {
    return this.ai.transform(dto.operation, dto.text, {
      tone: dto.tone,
      language: dto.language,
    });
  }

  /**
   * Streams the answer as Server-Sent Events.
   * @Res() = "I'll write the response myself" — Nest won't send a return value for us.
   */
  @Post('transform/stream')
  async transformStream(
    @Body() dto: TransformDto,
    @Res() res: Response,
  ): Promise<void> {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    let clientGone = false;
    res.on('close', () => {
      clientGone = true;
    });

    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      for await (const piece of this.ai.transformStream(
        dto.operation,
        dto.text,
        {
          tone: dto.tone,
          language: dto.language,
        },
      )) {
        if (clientGone) break;
        send('chunk', { text: piece });
      }
      if (!clientGone) {
        send('done', {});
      }
    } catch (error) {
      this.logger.error(
        `Error during streaming: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack : undefined,
      );

      if (error instanceof AiError) {
        send('error', {
          error: error.kind,
          message: ERROR_MAP[error.kind].message,
        });
      } else {
        send('error', { error: 'unknown', message: ERROR_MAP.unknown.message });
      }
    } finally {
      res.end();
    }
  }
}
