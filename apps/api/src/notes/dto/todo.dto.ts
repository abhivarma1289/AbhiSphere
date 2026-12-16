import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import type { TodoPriority } from '../schemas/note.schema';
import { BEFORE_OPTIONS, MAX_CUSTOM, MAX_EVERY, MIN_EVERY } from '../remind';

/** 🔔 Reminder settings (N13) — delivered from Wave 5. */
export class RemindDto {
  @ApiPropertyOptional({ default: true, description: 'ping at the due time' })
  @IsOptional()
  @IsBoolean()
  atDue?: boolean;

  @ApiPropertyOptional({
    example: [30, 1440],
    description: 'minutes before due',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(BEFORE_OPTIONS.length)
  @IsIn(BEFORE_OPTIONS, { each: true })
  before?: number[];

  @ApiPropertyOptional({
    example: 60,
    nullable: true,
    description: 'repeat every N minutes; null = no repeat',
  })
  @IsOptional()
  @IsInt()
  @Min(MIN_EVERY)
  @Max(MAX_EVERY)
  everyMin?: number | null;

  @ApiPropertyOptional({ enum: ['done', 'due'], default: 'done' })
  @IsOptional()
  @IsIn(['done', 'due'])
  until?: 'done' | 'due';

  @ApiPropertyOptional({ example: ['2026-12-20T04:30:00.000Z'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_CUSTOM)
  @IsISO8601({}, { each: true })
  custom?: string[];
}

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

  @ApiPropertyOptional({
    type: RemindDto,
    nullable: true,
    description: 'null = back to the default (at due time)',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => RemindDto)
  remind?: RemindDto | null;
}
