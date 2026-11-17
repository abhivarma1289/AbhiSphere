import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  OPERATION_INSTRUCTIONS,
  TONES,
  type Operation,
  type Tone,
} from '../prompts/transform.prompt';

const OPERATIONS = Object.keys(OPERATION_INSTRUCTIONS) as Operation[];
const TONE_NAMES = Object.keys(TONES) as Tone[];

export class TransformDto {
  // TODO 2: operation — required, must be one of OPERATIONS
  //   decorators: @ApiProperty({ enum: OPERATIONS, example: 'fix-grammar' }) and @IsIn(OPERATIONS)
  @ApiProperty({ enum: OPERATIONS, example: 'fix-grammar' })
  @IsIn(OPERATIONS)
  operation: Operation;

  @ApiProperty({ example: 'i has went to market yesterday' })
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  text: string;

  @ApiPropertyOptional({ enum: TONE_NAMES, example: 'friendly' })
  @IsOptional()
  @IsIn(TONE_NAMES)
  tone?: Tone;

  @ApiPropertyOptional({ example: 'Telugu' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  language?: string;
}
