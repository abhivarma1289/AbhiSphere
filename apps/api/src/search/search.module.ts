import { Module } from '@nestjs/common';
import { NotesModule } from '../notes/notes.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { DebtsModule } from '../debts/debts.module';
import { ConversationsModule } from '../conversations/conversations.module';
import { VaultModule } from '../vault/vault.module';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

@Module({
  imports: [
    NotesModule,
    ExpensesModule,
    DebtsModule,
    ConversationsModule,
    VaultModule,
  ],
  controllers: [SearchController],
  providers: [SearchService],
})
export class SearchModule {}
