import { Module } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { TasksModule } from './tasks/tasks.module';
import { NotesModule } from './notes/notes.module';
import { ExpensesModule } from './expenses/expenses.module';
import { DebtsModule } from './debts/debts.module';
import { RemindersModule } from './reminders/reminders.module';
import { SearchModule } from './search/search.module';
import { VaultModule } from './vault/vault.module';
import { ConversationsModule } from './conversations/conversations.module';
import { createValidationPipe } from './common/validation';
import { AiModule } from './ai/ai.module';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { UserThrottlerGuard } from './common/user-throttler.guard';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // 🔒 rate limit: 120 requests / minute per user overall (AI routes have stricter limits)
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    MongooseModule.forRoot(process.env.MONGO_URI as string),
    AiModule,
    AuthModule,
    TasksModule,
    NotesModule,
    ExpensesModule,
    DebtsModule,
    RemindersModule,
    SearchModule,
    VaultModule,
    ConversationsModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: UserThrottlerGuard },
    AppService,
    // Global validation for every route.
    // Registered here (not in main.ts) so tests that build the module get it too.
    { provide: APP_PIPE, useFactory: createValidationPipe },
  ],
})
export class AppModule {}
