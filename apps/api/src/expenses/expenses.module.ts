import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';
import {
  Expense,
  ExpenseRule,
  ExpenseRuleSchema,
  ExpenseSettings,
  ExpenseSettingsSchema,
  ExpenseSchema,
} from './schemas/expense.schema';
import { AiModule } from '../ai/ai.module';
import { StatementImportService } from './statement-import.service';
import { SyncService } from './sync.service';
import { SyncController } from './sync.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Expense.name, schema: ExpenseSchema },
      { name: ExpenseRule.name, schema: ExpenseRuleSchema },
      { name: ExpenseSettings.name, schema: ExpenseSettingsSchema },
    ]),
    AiModule, // statement reading
  ],
  controllers: [ExpensesController, SyncController],
  providers: [ExpensesService, StatementImportService, SyncService],
  exports: [ExpensesService], // the chat AI uses it (spending questions, "spent 250 on lunch")
})
export class ExpensesModule {}
