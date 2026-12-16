import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class ListNotesQueryDto {
  @ApiPropertyOptional({ description: 'Only notes with this tag' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  tag?: string;

  @ApiPropertyOptional({
    enum: ['note', 'task', 'voice', 'document'],
    description: 'Only this kind of item',
  })
  @IsOptional()
  @IsIn(['note', 'task', 'voice', 'document'])
  type?: 'note' | 'task' | 'voice' | 'document';

  @ApiPropertyOptional({
    description: 'Tasks only: true = done, false = still to do',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }): unknown =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  done?: boolean;

  @ApiPropertyOptional({
    description:
      'Tasks due BEFORE this time (e.g. end of today → today + overdue)',
  })
  @IsOptional()
  @IsISO8601()
  dueBefore?: string;

  @ApiPropertyOptional({ description: 'Tasks due at/after this time' })
  @IsOptional()
  @IsISO8601()
  dueAfter?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
