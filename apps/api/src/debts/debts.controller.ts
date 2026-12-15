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
import { DebtsService } from './debts.service';
import {
  CreateDebtDto,
  DebtPaymentDto,
  ListDebtsQueryDto,
  SplitBillDto,
  UpdateDebtDto,
} from './dto/debt.dto';

/** AuthMiddleware puts the verified Firebase user on the request. */
type AuthedRequest = Request & { user: { uid: string } };

@ApiTags('debts')
@ApiBearerAuth('firebase')
@Controller('debts')
export class DebtsController {
  constructor(private readonly debts: DebtsService) {}

  @Post()
  create(@Req() req: AuthedRequest, @Body() dto: CreateDebtDto) {
    return this.debts.create(req.user.uid, dto);
  }

  @Get()
  list(@Req() req: AuthedRequest, @Query() q: ListDebtsQueryDto) {
    return this.debts.findAll(req.user.uid, q);
  }

  /** 📊 I owe · owed to me · per person */
  @Get('summary')
  summary(@Req() req: AuthedRequest) {
    return this.debts.summary(req.user.uid);
  }

  /** 🍽️ split a bill I paid */
  @Post('split')
  split(@Req() req: AuthedRequest, @Body() dto: SplitBillDto) {
    return this.debts.split(req.user.uid, dto);
  }

  @Put(':id')
  update(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateDebtDto,
  ) {
    return this.debts.update(req.user.uid, id, dto);
  }

  @Post(':id/payments')
  addPayment(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: DebtPaymentDto,
  ) {
    return this.debts.addPayment(req.user.uid, id, dto);
  }

  @Delete(':id/payments/:paymentId')
  removePayment(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('paymentId', ParseObjectIdPipe) paymentId: string,
  ) {
    return this.debts.removePayment(req.user.uid, id, paymentId);
  }

  @Post(':id/settle')
  settle(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    return this.debts.settle(req.user.uid, id);
  }

  @Delete(':id')
  remove(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    return this.debts.remove(req.user.uid, id);
  }
}
