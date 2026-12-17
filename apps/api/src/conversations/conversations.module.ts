import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiModule } from '../ai/ai.module';
import { NotesModule } from '../notes/notes.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { DebtsModule } from '../debts/debts.module';
import { RemindersModule } from '../reminders/reminders.module';
import { ConversationsController } from './conversations.controller';
import { ConversationsService } from './conversations.service';
import { LiveVoiceController } from './live-voice.controller';
import { LiveVoiceService } from './live-voice.service';
import {
  Conversation,
  ConversationSchema,
} from './schemas/conversation.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Conversation.name, schema: ConversationSchema },
    ]),
    AiModule, // gives us CHAT_PROVIDER
    NotesModule, // gives us NotesService.search() for RAG
    ExpensesModule,
    DebtsModule,
    RemindersModule, // 📞 reminder calls: what the call is about + snooze // "who owes me?" + "took 6k from Jagadesh" // spending questions + "spent 250 on lunch"
  ],
  controllers: [ConversationsController, LiveVoiceController],
  providers: [ConversationsService, LiveVoiceService], // 🎙️ live voice (Wave 6)
  exports: [ConversationsService], // 🔎 app-wide search (N5)
})
export class ConversationsModule {}
