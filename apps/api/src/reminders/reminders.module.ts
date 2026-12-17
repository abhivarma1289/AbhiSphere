import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Note, NoteSchema } from '../notes/schemas/note.schema';
import { Debt, DebtSchema } from '../debts/schemas/debt.schema';
import {
  VaultDocument,
  VaultDocumentSchema,
} from '../vault/schemas/vault-document.schema';
import { NotesModule } from '../notes/notes.module';
import { DebtsModule } from '../debts/debts.module';
import {
  PushSubscription,
  PushSubscriptionSchema,
} from './schemas/push-subscription.schema';
import { PushService } from './push.service';
import { RemindersService } from './reminders.service';
import { RemindersController } from './reminders.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Note.name, schema: NoteSchema },
      { name: Debt.name, schema: DebtSchema },
      { name: VaultDocument.name, schema: VaultDocumentSchema },
      { name: PushSubscription.name, schema: PushSubscriptionSchema },
    ]),
    NotesModule, // "Done" on a task notification
    DebtsModule, // "Done" on a loan notification
  ],
  controllers: [RemindersController],
  providers: [PushService, RemindersService],
  exports: [RemindersService], // 📞 reminder calls (live voice)
})
export class RemindersModule {}
