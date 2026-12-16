import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ExpensesModule } from '../expenses/expenses.module';
import { DebtsController } from './debts.controller';
import { DebtsService } from './debts.service';
import { Debt, DebtSchema } from './schemas/debt.schema';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Debt.name, schema: DebtSchema }]),
    ExpensesModule, // a bill split logs my share as an expense
  ],
  controllers: [DebtsController],
  providers: [DebtsService],
  exports: [DebtsService], // the chat AI uses it ("who owes me?", "took 6k from Jagadesh")
})
export class DebtsModule {}
