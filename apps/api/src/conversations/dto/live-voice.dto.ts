import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsMongoId,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const LIVE_VOICES = ['Zephyr', 'Kore', 'Puck', 'Charon'] as const;

/** 🎙️ start a live voice conversation */
export class StartLiveDto {
  @ApiPropertyOptional({ enum: LIVE_VOICES, default: 'Zephyr' })
  @IsOptional()
  @IsIn(LIVE_VOICES)
  voice?: (typeof LIVE_VOICES)[number];

  @ApiPropertyOptional({
    example: 'Aura',
    description: "the assistant's name (you call it 'Hey Aura')",
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  assistantName?: string;

  @ApiPropertyOptional({
    enum: ['task', 'debt', 'vault'],
    description: '📞 a reminder call about this item',
  })
  @IsOptional()
  @IsIn(['task', 'debt', 'vault'])
  callKind?: 'task' | 'debt' | 'vault';

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  callId?: string;

  @ApiPropertyOptional({
    default: true,
    description: 'may it look things up in my notes / tasks / money?',
  })
  @IsOptional()
  @IsBoolean()
  useNotes?: boolean;
}

/** a tool the live AI called — the browser passes it on; WE check and run it */
export class LiveToolDto {
  @ApiProperty({ example: 'list_tasks' })
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name: string;

  @ApiPropertyOptional({ example: { status: 'open' } })
  @IsOptional()
  @IsObject()
  args?: Record<string, unknown>;
}

export class LiveTurnDto {
  @ApiProperty({ enum: ['user', 'assistant'] })
  @IsIn(['user', 'assistant'])
  role: 'user' | 'assistant';

  @ApiProperty()
  @IsString()
  @MaxLength(4000)
  text: string;
}

/** what was said (live captions) → saved in the chat */
export class LiveTranscriptDto {
  @ApiProperty({ type: [LiveTurnDto] })
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => LiveTurnDto)
  turns: LiveTurnDto[];
}
