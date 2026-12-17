import { Body, Controller, Param, Post, Req } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { LiveVoiceService } from './live-voice.service';
import {
  LiveToolDto,
  LiveTranscriptDto,
  StartLiveDto,
} from './dto/live-voice.dto';

type AuthedRequest = Request & {
  user: { uid: string; email?: string; name?: string };
};

const firstName = (u: AuthedRequest['user']) =>
  u.name?.trim() ||
  (u.email ?? '')
    .split('@')[0]
    .split(/[._\-+\d]+/)
    .find(Boolean);

/** 🎙️ Live voice — start (short-lived token), tools, transcript */
@ApiTags('voice')
@ApiBearerAuth('firebase')
@Controller('voice/live')
export class LiveVoiceController {
  constructor(private readonly live: LiveVoiceService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('start')
  start(@Req() req: AuthedRequest, @Body() dto: StartLiveDto) {
    return this.live.start(req.user.uid, firstName(req.user), dto);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post(':id/tool')
  tool(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: LiveToolDto,
  ) {
    return this.live.tool(req.user.uid, String(id), dto.name, dto.args);
  }

  @Post(':id/transcript')
  transcript(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: LiveTranscriptDto,
  ) {
    return this.live.transcript(req.user.uid, String(id), dto.turns);
  }
}
