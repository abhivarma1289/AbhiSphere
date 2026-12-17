import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Headers,
  HttpCode,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CallsService } from './calls.service';
import { CallSettingsDto } from './dto/call-settings.dto';
import { validTwilioSignature } from './twilio';
import { RemindersService } from '../reminders/reminders.service';

type AuthedRequest = Request & {
  user: { uid: string; email?: string; name?: string };
};
const firstName = (u: AuthedRequest['user']) =>
  (
    u.name?.trim().split(/\s+/)[0] ||
    (u.email ?? '')
      .split('@')[0]
      .split(/[._\-+\d]+/)
      .find(Boolean) ||
    ''
  )
    .replace(/[^\p{L}' -]/gu, '')
    .slice(0, 30);

/** 📞 Phone-call reminders: my settings + Twilio's webhooks */
@ApiTags('calls')
@Controller('calls')
export class CallsController {
  constructor(
    private readonly calls: CallsService,
    private readonly reminders: RemindersService,
  ) {}

  @ApiBearerAuth('firebase')
  @Get('settings')
  settings(@Req() req: AuthedRequest) {
    return this.calls.getSettings(req.user.uid);
  }

  @ApiBearerAuth('firebase')
  @Put('settings')
  save(@Req() req: AuthedRequest, @Body() dto: CallSettingsDto) {
    return this.calls.saveSettings(req.user.uid, firstName(req.user), dto);
  }

  /** "Call me now" — rings about your next open task */
  @ApiBearerAuth('firebase')
  @Throttle({ default: { limit: 3, ttl: 10 * 60_000 } })
  @Post('test')
  test(@Req() req: AuthedRequest) {
    return this.reminders.testPhoneCall(req.user.uid);
  }

  // ── ☎️ Twilio → us (no login: Twilio's signature + our signed token) ──

  private checkTwilio(req: Request, sig?: string) {
    const ok = validTwilioSignature(
      this.calls.authToken,
      this.calls.fullUrl(req.originalUrl),
      (req.body ?? {}) as Record<string, unknown>,
      sig,
    );
    if (!ok) throw new ForbiddenException();
  }

  @ApiExcludeEndpoint()
  @Post('twilio/voice')
  @HttpCode(200)
  @Header('Content-Type', 'text/xml')
  voice(
    @Req() req: Request,
    @Headers('x-twilio-signature') sig: string | undefined,
    @Query('t') token = '',
  ) {
    this.checkTwilio(req, sig);
    return this.calls.answer(token);
  }

  @ApiExcludeEndpoint()
  @Post('twilio/gather')
  @HttpCode(200)
  @Header('Content-Type', 'text/xml')
  gather(
    @Req() req: Request,
    @Headers('x-twilio-signature') sig: string | undefined,
    @Query('t') token = '',
    @Query('n') n = '1',
  ) {
    this.checkTwilio(req, sig);
    const said = String(
      (req.body as { SpeechResult?: string })?.SpeechResult ?? '',
    );
    return this.calls.reply(token, Number(n) || 1, said.slice(0, 300));
  }
}
