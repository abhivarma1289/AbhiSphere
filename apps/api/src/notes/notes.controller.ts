import { Throttle } from '@nestjs/throttler';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Res,
  Req,
  BadRequestException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import type { Request, Response } from 'express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { MAX_UPLOAD_BYTES } from './text-extraction';
import { NotesService } from './notes.service';
import { CreateNoteDto } from './dto/create-note.dto';
import { UpdateNoteDto } from './dto/update-note.dto';
import { ListNotesQueryDto } from './dto/list-notes-query.dto';
import { SearchNotesQueryDto } from './dto/search-notes-query.dto';
import { VoiceNoteDto } from './dto/voice-note.dto';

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
  // 🔒 upload = OCR + many embeddings → max 10 per minute per user
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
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

  /**
   * 🎤 Voice note: a recording (field "audio") → transcript + title → a searchable note.
   * Optional form field "lang" (e.g. "te-IN") helps the transcription.
   */
  // 🔒 voice = transcription + embeddings → max 10 per minute per user
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('voice')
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
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    }),
  )
  voice(
    @Req() req: AuthedRequest,
    @UploadedFile() audio: Express.Multer.File | undefined,
    @Body() body: VoiceNoteDto,
  ) {
    if (!audio)
      throw new BadRequestException('Attach a recording in the "audio" field.');
    return this.notes.createVoiceNote(req.user.uid, audio, body.lang);
  }

  /** ✅ Wave 2: how many old tasks still need moving into the Vault */
  @Get('import-tasks')
  pendingTaskImport(@Req() req: AuthedRequest) {
    return this.notes.pendingTaskImport(req.user.uid);
  }

  /** ✅ Wave 2: copy my old tasks into notes (safe to run twice — no duplicates) */
  @Post('import-tasks')
  importTasks(@Req() req: AuthedRequest) {
    return this.notes.importTasks(req.user.uid);
  }

  /**
   * The ORIGINAL uploaded file (PDF, photo, DOCX…).
   * ?download=1 → "save as" (attachment); otherwise shown in the browser (inline).
   */
  @Get(':id/file')
  async file(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Query('download') download: string | undefined,
    @Res() res: Response,
  ) {
    const f = await this.notes.getOriginalFile(req.user.uid, id);
    const disposition = download === '1' ? 'attachment' : 'inline';
    const asciiName = f.fileName.replace(/[^\w. -]/g, '_'); // old browsers
    res.set({
      'Content-Type': f.contentType, // from OUR safe list, never the uploader's claim
      'Content-Length': String(f.length),
      'Content-Disposition': `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(f.fileName)}`,
      'X-Content-Type-Options': 'nosniff', // browser must not "guess" a more dangerous type
      'Cache-Control': 'private, no-store', // personal files: never cached by proxies
    });
    f.stream.on('error', () => res.destroy());
    f.stream.pipe(res);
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
  // 🔒 search = 1 AI call per search → max 60 per minute per user
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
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
