import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Post,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { timingSafeEqual } from 'crypto';
import { RemindersService } from './reminders.service';
import { PushService } from './push.service';
import {
  CallStyleDto,
  ReminderActionDto,
  SubscribeDto,
  UnsubscribeDto,
} from './dto/push.dto';

type AuthedRequest = Request & { user: { uid: string } };

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

@ApiTags('reminders')
@Controller()
export class RemindersController {
  constructor(
    private readonly reminders: RemindersService,
    private readonly push: PushService,
    private readonly config: ConfigService,
  ) {}

  // ── 🔔 my devices (logged in) ──
  @ApiBearerAuth('firebase')
  @Post('push/subscribe')
  subscribe(@Req() req: AuthedRequest, @Body() dto: SubscribeDto) {
    return this.push.subscribe(req.user.uid, dto);
  }

  @ApiBearerAuth('firebase')
  @Delete('push/subscribe')
  unsubscribe(@Req() req: AuthedRequest, @Body() dto: UnsubscribeDto) {
    return this.push.unsubscribe(req.user.uid, dto.endpoint);
  }

  @ApiBearerAuth('firebase')
  @Get('push/status')
  async status(
    @Req() req: AuthedRequest,
    @Query('endpoint') endpoint?: string,
  ) {
    return {
      enabled: this.push.enabled,
      devices: await this.push.devices(req.user.uid),
      callStyle: await this.push.callStyleOf(req.user.uid, endpoint),
    };
  }

  @ApiBearerAuth('firebase')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('push/test-call')
  testCall(@Req() req: AuthedRequest) {
    return this.reminders.testCall(req.user.uid);
  }

  /** 📞 this device: reminders as a ringing call */
  @ApiBearerAuth('firebase')
  @Post('push/call-style')
  callStyle(@Req() req: AuthedRequest, @Body() dto: CallStyleDto) {
    return this.push.setCallStyle(req.user.uid, dto.endpoint, dto.on);
  }

  @ApiBearerAuth('firebase')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('push/test')
  async test(@Req() req: AuthedRequest) {
    return { sent: await this.reminders.test(req.user.uid) };
  }

  // ── ⏰ the clock: Cloud Scheduler calls this every minute (secret header, no login) ──
  @Post('reminders/tick')
  tick(@Headers('x-cron-secret') secret?: string) {
    const expected = this.config.get<string>('CRON_SECRET');
    if (!expected || !secret || !same(secret, expected))
      throw new UnauthorizedException();
    return this.reminders.tick();
  }

  // ── a notification button (signed token instead of a login) ──
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('reminders/action')
  action(@Body() dto: ReminderActionDto) {
    return this.reminders.action(dto.token, dto.action);
  }
}
