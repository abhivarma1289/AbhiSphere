import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { NotesController } from './notes.controller';
import { NotesService } from './notes.service';
import { Note, NoteSchema } from './schemas/note.schema';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Note.name, schema: NoteSchema }]),
    AiModule,
  ],
  controllers: [NotesController],
  providers: [NotesService],
  exports: [NotesService], // ConversationsModule uses search() for RAG
})
export class NotesModule {}
