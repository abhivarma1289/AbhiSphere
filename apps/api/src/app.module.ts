import { Module } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { TasksModule } from './tasks/tasks.module';
import { NotesModule } from './notes/notes.module';
import { ConversationsModule } from './conversations/conversations.module';
import { createValidationPipe } from './common/validation';
import { AiModule } from './ai/ai.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRoot(process.env.MONGO_URI as string),
    AiModule,
    AuthModule,
    TasksModule,
    NotesModule,
    ConversationsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Global validation for every route.
    // Registered here (not in main.ts) so tests that build the module get it too.
    { provide: APP_PIPE, useFactory: createValidationPipe },
  ],
})
export class AppModule {}
