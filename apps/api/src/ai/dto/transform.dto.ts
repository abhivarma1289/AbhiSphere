import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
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
  @ApiProperty({ enum: OPERATIONS, example: 'fix-grammar' })
  @IsIn(OPERATIONS)
  operation: Operation;

  @ApiProperty({ example: 'i has went to market yesterday' })
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  text: string;

  @ApiPropertyOptional({ enum: TONE_NAMES, example: 'friendly' })
  // Required for 'tone'; for other operations it's optional, but still checked if sent.
  @ValidateIf(
    (dto: TransformDto) => dto.operation === 'tone' || dto.tone !== undefined,
  )
  @IsNotEmpty({ message: 'Tone is required for tone transformation.' })
  @IsIn(TONE_NAMES)
  tone?: Tone;

  @ApiPropertyOptional({ example: 'Telugu' })
  // Required for 'translate'; for other operations it's optional, but still checked if sent.
  @ValidateIf(
    (dto: TransformDto) =>
      dto.operation === 'translate' || dto.language !== undefined,
  )
  @IsNotEmpty({ message: 'Language is required for translation.' })
  @IsString()
  @MaxLength(50)
  language?: string;
}
