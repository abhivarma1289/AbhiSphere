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
  constructor(private readonly expenses: ExpensesService) {}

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
