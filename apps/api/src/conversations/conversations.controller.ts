import { Throttle } from '@nestjs/throttler';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Logger,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AiError } from '../ai/providers/chat-provider';
import { ERROR_MAP } from '../ai/ai-error.filter';
import { ConversationsService } from './conversations.service';
import { SendMessageDto } from './dto/send-message.dto';
import { DecideActionDto } from './dto/decide-action.dto';

/** AuthMiddleware puts the verified Firebase user on the request. */
type AuthedRequest = Request & {
  user: { uid: string; name?: string; email?: string };
};

/** Google login → its name · email login → "abhi.varma@…" → "Abhi" (same rule as the web app) */
function nameFor(user: AuthedRequest['user']): string | undefined {
  if (user.name?.trim()) return user.name;
  const first = (user.email ?? '')
    .split('@')[0]
    .split(/[._\-+\d]+/)
    .find(Boolean);
  return first
    ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase()
    : undefined;
}

@ApiTags('conversations')
@ApiBearerAuth('firebase')
@Controller('conversations')
export class ConversationsController {
  private readonly logger = new Logger('Chat');

  constructor(private readonly conversations: ConversationsService) {}

  @Get()
  list(@Req() req: AuthedRequest) {
    return this.conversations.list(req.user.uid);
  }

  @Get(':id')
  get(@Req() req: AuthedRequest, @Param('id', ParseObjectIdPipe) id: string) {
    return this.conversations.findOne(req.user.uid, id);
  }

  /** ✍️ Save / Cancel a proposal card (the AI never saves by itself). */
  @Post(':id/actions/:actionId')
  decideAction(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('actionId') actionId: string,
    @Body() dto: DecideActionDto,
  ) {
    if (!/^[a-f0-9]{16}$/.test(actionId))
      throw new BadRequestException('Bad action id');
    return this.conversations.decideAction(
      req.user.uid,
      id,
      actionId,
      dto.decision,
    );
  }

  /** 🏷️ Name this chat with AI (after its first answer). Uses AI quota → AI rate limit. */
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post(':id/title')
  title(@Req() req: AuthedRequest, @Param('id', ParseObjectIdPipe) id: string) {
    return this.conversations.generateTitle(req.user.uid, id);
  }

  /** Delete ALL my conversations. Declared before ':id' routes on purpose. */
  @Delete()
  removeAll(@Req() req: AuthedRequest) {
    return this.conversations.removeAll(req.user.uid);
  }

  @Delete(':id')
  remove(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    return this.conversations.remove(req.user.uid, id);
  }

  /**
   * Send a message and stream the reply (SSE).
   * Events: `meta` {conversationId, title} → many `chunk` {text} → `done` | `error`.
   * No conversationId in the body = start a new chat (its id arrives in `meta`).
   */
  // 🔒 each message = an AI answer → max 30 per minute per user
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('messages/stream')
  async sendMessage(
    @Req() req: AuthedRequest,
    @Body() dto: SendMessageDto,
    @Res() res: Response,
  ): Promise<void> {
    const userId = req.user.uid;

    // BEFORE the stream: save my message. A wrong id → normal 404 JSON response.
    const conversation = await this.conversations.addUserMessage(
      userId,
      dto.conversationId,
      dto.message,
    );

    // RAG: find my related notes BEFORE streaming (an AI error here → normal error response)
    const sources = dto.useNotes
      ? await this.conversations.findSources(userId, dto.message)
      : null;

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

    // Tell the browser which chat this is (important for a NEW chat)
    send('meta', {
      conversationId: conversation._id.toString(),
      title: conversation.title,
    });

    // Show the sources in the browser right away (titles + ids, not the full text)
    if (sources) {
      send('sources', {
        sources: sources.map((s) => ({ noteId: s.noteId, title: s.title })),
      });
    }

    try {
      for await (const event of this.conversations.streamReply(
        userId,
        conversation,
        sources,
        nameFor(req.user),
      )) {
        if (clientGone) break; // user tapped Stop → generator's `finally` saves the partial reply
        if (event.type === 'text') send('chunk', { text: event.text });
        // a tool found more notes (e.g. tasks) → the browser's source list grows
        else if (event.type === 'sources')
          send('sources', { sources: event.sources });
        // ✍️ a proposal → the browser shows a Save / Cancel card
        else send('action', { action: event.action });
      }
      if (!clientGone) send('done', {});
    } catch (error) {
      this.logger.error(
        `Chat stream failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      const kind = error instanceof AiError ? error.kind : 'unknown';
      send('error', { error: kind, message: ERROR_MAP[kind].message });
    } finally {
      res.end();
    }
  }
}
