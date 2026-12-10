import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { NotesController } from './notes.controller';
import { NotesService } from './notes.service';
import { FileStorageService } from './file-storage.service';
import { Note, NoteSchema } from './schemas/note.schema';
import { NoteChunk, NoteChunkSchema } from './schemas/note-chunk.schema';
import { Task, TaskSchema } from '../tasks/schemas/task.schema';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Note.name, schema: NoteSchema },
      { name: NoteChunk.name, schema: NoteChunkSchema },
      { name: Task.name, schema: TaskSchema }, // Wave 2: old tasks → Vault
    ]),
    AiModule,
  ],
  controllers: [NotesController],
  providers: [NotesService, FileStorageService],
  exports: [NotesService], // ConversationsModule uses search() for RAG
})
export class NotesModule {}
