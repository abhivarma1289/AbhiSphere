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
  BadRequestException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import type { Request } from 'express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { MAX_UPLOAD_BYTES } from './text-extraction';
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

  /**
   * Upload a document (PDF, DOCX, TXT, MD, or a photo/scan: JPG, PNG, WEBP, HEIC) → saved as a note + searchable chunks.
   * multipart/form-data with a field named "file". Max 10 MB.
   */
  @Post('upload')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    }),
  )
  upload(
    @Req() req: AuthedRequest,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file)
      throw new BadRequestException('Attach a file in the "file" field.');
    return this.notes.uploadDocument(req.user.uid, file);
  }

  /** Retry indexing an uploaded document (e.g. after hitting the AI rate limit). */
  @Post(':id/reindex')
  reindex(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    return this.notes.reindexDocument(req.user.uid, id);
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
