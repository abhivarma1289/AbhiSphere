import { Body, Controller, Logger, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AiService } from './ai.service';
import { TransformDto } from './dto/transform.dto';
import { AiError } from './providers/chat-provider';
import { ERROR_MAP } from './ai-error.filter';

@ApiTags('ai')
@ApiBearerAuth('firebase')
@Controller('ai')
export class AiController {
  private readonly logger = new Logger('AI');

  constructor(private readonly ai: AiService) {}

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
    // TODO 1: SSE headers, then send them right away
    //   res.setHeader('Content-Type', 'text/event-stream');
    //   res.setHeader('Cache-Control', 'no-cache');
    //   res.setHeader('Connection', 'keep-alive');
    //   res.flushHeaders();   ← from here on, the status (200) is LOCKED
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    // TODO 2: notice when the browser goes away (Stop button / tab closed)
    //   let clientGone = false;
    //   res.on('close', () => { clientGone = true; });
    let clientGone = false;
    res.on('close', () => {
      clientGone = true;
    });

    // TODO 3: a small helper that writes ONE event in SSE format:
    //   event: <name>\ndata: <JSON>\n\n      ← the blank line ends the event
    //   const send = (event: string, data: unknown) => res.write(`...`);
    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      // TODO 4: for await over this.ai.transformStream(...)
      //   - if clientGone → break   (stops the generator → stops Gemini)
      //   - otherwise send('chunk', { text: piece })
      //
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
      // TODO 5: after the loop — only if the client is still there → send('done', {})
      if (!clientGone) {
        send('done', {});
      }
    } catch (error) {
      // TODO 6: the 200 is already sent, so the filter CAN'T help here.
      //   - log the full error with this.logger.error(...)
      //   - if error instanceof AiError → send('error', { error: error.kind, message: ERROR_MAP[error.kind].message })
      //   - otherwise                   → send('error', { error: 'unknown', message: ERROR_MAP.unknown.message })
      //   (you'll need to `export` ERROR_MAP from ai-error.filter.ts and import it + AiError here)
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
      // TODO 7: close the response — res.end()
      res.end();
    }
  }
}
