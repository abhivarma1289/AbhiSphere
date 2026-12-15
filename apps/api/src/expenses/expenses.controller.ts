import { Throttle } from '@nestjs/throttler';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  BadRequestException,
  UploadedFile,
  UseInterceptors,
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
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { StatementImportService } from './statement-import.service';
import {
  ImportExpensesDto,
  ParseStatementDto,
} from './dto/import-expenses.dto';
import { ExpensesService } from './expenses.service';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';
import {
  ExpenseRangeQueryDto,
  ListExpensesQueryDto,
} from './dto/list-expenses-query.dto';

/** AuthMiddleware puts the verified Firebase user on the request. */
type AuthedRequest = Request & { user: { uid: string } };

@ApiTags('expenses')
@ApiBearerAuth('firebase')
@Controller('expenses')
export class ExpensesController {
  constructor(
    private readonly expenses: ExpensesService,
    private readonly statements: StatementImportService,
  ) {}

  /**
   * 🧾 Read a bank / card statement (PDF, CSV, TXT, photo) → rows to REVIEW. Nothing is saved.
   * multipart: "file" (max 10 MB) + optional "password". The file is never stored.
   */
  @Throttle({ default: { limit: 6, ttl: 60_000 } }) // AI-heavy
  @Post('import/parse')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        password: { type: 'string' },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    }),
  )
  parseStatement(
    @Req() req: AuthedRequest,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: ParseStatementDto,
  ) {
    if (!file) throw new BadRequestException('Attach the statement as "file".');
    return this.statements.parse(req.user.uid, file, dto.password || undefined);
  }

  /** ✅ Save the reviewed rows (+ learn my categories) */
  @Post('import')
  importRows(@Req() req: AuthedRequest, @Body() dto: ImportExpensesDto) {
    return this.statements.import(req.user.uid, dto.items);
  }

  @Post()
  create(@Req() req: AuthedRequest, @Body() dto: CreateExpenseDto) {
    return this.expenses.create(req.user.uid, dto);
  }

  @Get()
  list(@Req() req: AuthedRequest, @Query() q: ListExpensesQueryDto) {
    return this.expenses.findAll(req.user.uid, q);
  }

  /** 📊 totals for a range (the app sends this month's start/end) */
  @Get('summary')
  summary(@Req() req: AuthedRequest, @Query() q: ExpenseRangeQueryDto) {
    return this.expenses.summary(req.user.uid, q);
  }

  @Get(':id')
  get(@Req() req: AuthedRequest, @Param('id', ParseObjectIdPipe) id: string) {
    return this.expenses.findOne(req.user.uid, id);
  }

  @Put(':id')
  update(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateExpenseDto,
  ) {
    return this.expenses.update(req.user.uid, id, dto);
  }

  @Delete(':id')
  remove(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    return this.expenses.remove(req.user.uid, id);
  }
}
