import { Controller, Get, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { SearchService } from './search.service';

type AuthedRequest = Request & { user: { uid: string } };

class SearchQueryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  q: string;
}

@ApiTags('search')
@ApiBearerAuth('firebase')
@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  /** 🔎 one box → notes · tasks · expenses · lend & borrow · chats */
  @Throttle({ default: { limit: 40, ttl: 60_000 } }) // notes part uses the AI (embeddings)
  @Get()
  everything(@Req() req: AuthedRequest, @Query() dto: SearchQueryDto) {
    return this.search.everything(req.user.uid, dto.q.trim());
  }
}
