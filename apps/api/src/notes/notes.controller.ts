import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import type { Request } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { NotesService } from './notes.service';
import { CreateNoteDto } from './dto/create-note.dto';
import { UpdateNoteDto } from './dto/update-note.dto';
import { ListNotesQueryDto } from './dto/list-notes-query.dto';
import { SearchNotesQueryDto } from './dto/search-notes-query.dto';

/** AuthMiddleware puts the verified Firebase user on the request. (A @CurrentUser() decorator comes in step 0.2.) */
type AuthedRequest = Request & { user: { uid: string } };

@ApiTags('notes')
@ApiBearerAuth('firebase')
@Controller('notes')
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Post()
  create(@Req() req: AuthedRequest, @Body() dto: CreateNoteDto) {
    return this.notes.create(req.user.uid, dto);
  }

  /** Gives report cards to my notes that don't have one yet (e.g. notes saved before L2). */
  @Post('embeddings/backfill')
  backfill(@Req() req: AuthedRequest) {
    return this.notes.backfillEmbeddings(req.user.uid);
  }

  @Get()
  list(@Req() req: AuthedRequest, @Query() query: ListNotesQueryDto) {
    return this.notes.findAll(req.user.uid, query);
  }

  /**
   * Search by MEANING. Must be declared BEFORE @Get(':id') —
   * otherwise Nest would treat "search" as an :id.
   */
  @Get('search')
  search(@Req() req: AuthedRequest, @Query() query: SearchNotesQueryDto) {
    return this.notes.search(req.user.uid, query.q, query.limit ?? 5);
  }

  @Get(':id')
  get(@Req() req: AuthedRequest, @Param('id', ParseObjectIdPipe) id: string) {
    return this.notes.findOne(req.user.uid, id);
  }

  @Put(':id')
  update(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateNoteDto,
  ) {
    return this.notes.update(req.user.uid, id, dto);
  }

  @Delete(':id')
  remove(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    return this.notes.remove(req.user.uid, id);
  }
}
