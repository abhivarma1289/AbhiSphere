import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsISO8601, IsOptional } from 'class-validator';
import type { TodoPriority } from '../schemas/note.schema';

/** The to-do part of a note. Send `todo: null` to turn a task back into a plain note. */
export class TodoDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  done?: boolean;

  @ApiPropertyOptional({
    example: '2026-12-12T18:00:00.000Z',
    nullable: true,
    description: 'null = no due time',
  })
  @IsOptional()
  @IsISO8601()
  dueAt?: string | null;

  @ApiPropertyOptional({ enum: ['low', 'medium', 'high'], default: 'medium' })
  @IsOptional()
  @IsIn(['low', 'medium', 'high'])
  priority?: TodoPriority;
}
