import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { MAX_VAULT_FILE, VaultService } from './vault.service';
import {
  CreateVaultDocDto,
  UpdateVaultDocDto,
  VaultFoldersDto,
} from './dto/vault.dto';

type AuthedRequest = Request & { user: { uid: string } };

@ApiTags('vault')
@ApiBearerAuth('firebase')
@Controller('vault')
export class VaultController {
  constructor(private readonly vault: VaultService) {}

  @Get()
  list(@Req() req: AuthedRequest, @Query('folder') folder?: string) {
    return this.vault.list(req.user.uid, folder);
  }

  @Get('summary')
  summary(@Req() req: AuthedRequest) {
    return this.vault.summary(req.user.uid);
  }

  /** 📁 save your own folders (name + emoji logo). Docs in a removed folder move to "Other". */
  @Put('folders')
  setFolders(@Req() req: AuthedRequest, @Body() dto: VaultFoldersDto) {
    return this.vault.setFolders(req.user.uid, dto.folders);
  }

  @Get(':id')
  get(@Req() req: AuthedRequest, @Param('id', ParseObjectIdPipe) id: string) {
    return this.vault.get(req.user.uid, id);
  }

  @Post()
  create(@Req() req: AuthedRequest, @Body() dto: CreateVaultDocDto) {
    return this.vault.create(req.user.uid, dto);
  }

  @Put(':id')
  update(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateVaultDocDto,
  ) {
    return this.vault.update(req.user.uid, id, dto);
  }

  @Delete(':id')
  remove(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    return this.vault.remove(req.user.uid, id);
  }

  /** 📎 multipart "file" (PDF / photo, max 10 MB) — encrypted before it's stored */
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post(':id/files')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_VAULT_FILE, files: 1 } }),
  )
  addFile(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Attach the file as "file".');
    return this.vault.addFile(req.user.uid, id, file);
  }

  /** 👁 the decrypted file — never cached anywhere */
  @Get(':id/files/:fileId')
  async readFile(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('fileId', ParseObjectIdPipe) fileId: string,
    @Res() res: Response,
  ) {
    const f = await this.vault.readFile(req.user.uid, id, fileId);
    res.set({
      'Content-Type': f.mimeType, // from OUR list, never the uploader's claim
      'Content-Length': String(f.data.length),
      'Content-Disposition': `inline; filename="${encodeURIComponent(f.name)}"`,
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(f.data);
  }

  @Delete(':id/files/:fileId')
  removeFile(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('fileId', ParseObjectIdPipe) fileId: string,
  ) {
    return this.vault.removeFile(req.user.uid, id, fileId);
  }
}
