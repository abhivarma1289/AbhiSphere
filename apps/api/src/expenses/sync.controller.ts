import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Post,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { SyncService } from './sync.service';
import { SyncAlertsDto, SyncSmsDto } from './dto/sync.dto';

type AuthedRequest = Request & { user: { uid: string } };

@ApiTags('sync')
@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  /** 🔄 the Gmail script / SMS forwarder posts alerts here — authenticated by the sync key, not a login */
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('alerts')
  alerts(
    @Body() dto: SyncAlertsDto,
    @Headers('authorization') auth?: string,
    @Headers('x-sync-key') headerKey?: string,
  ) {
    const key = headerKey ?? auth?.replace(/^Bearer\s+/i, '');
    return this.sync.ingest(key, dto);
  }

  /** 📱 one SMS from MacroDroid (form fields from + body, header X-Sync-Key) */
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('sms')
  sms(@Body() dto: SyncSmsDto, @Headers('x-sync-key') key?: string) {
    return this.sync.ingest(key, {
      source: 'sms',
      messages: [{ from: dto.from, body: dto.body }],
    });
  }

  @ApiBearerAuth('firebase')
  @Get('status')
  status(@Req() req: AuthedRequest) {
    return this.sync.status(req.user.uid);
  }

  @ApiBearerAuth('firebase')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('key')
  createKey(@Req() req: AuthedRequest) {
    return this.sync.createKey(req.user.uid);
  }

  @ApiBearerAuth('firebase')
  @Delete('key')
  revokeKey(@Req() req: AuthedRequest) {
    return this.sync.revokeKey(req.user.uid);
  }
}
