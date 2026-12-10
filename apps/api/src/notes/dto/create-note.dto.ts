import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { TodoDto } from './todo.dto';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CreateNoteDto {
  @ApiProperty({ example: 'Groceries' })
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title: string;

  @ApiPropertyOptional({ example: 'Buy milk, eggs and bread on the way home' })
  @IsOptional()
  @IsString()
  @MaxLength(300000) // documents can be long (same cap as uploads)
  content?: string;

  @ApiPropertyOptional({ example: ['home', 'shopping'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(30, { each: true })
  tags?: string[];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  pinned?: boolean;

  @ApiPropertyOptional({
    type: TodoDto,
    nullable: true,
    description: 'makes the note a task; null = plain note',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => TodoDto)
  todo?: TodoDto | null;
}
