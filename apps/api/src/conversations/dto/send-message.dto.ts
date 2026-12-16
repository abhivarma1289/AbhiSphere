import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class SendMessageDto {
  @ApiPropertyOptional({
    description: 'Leave empty to start a NEW chat; send the id to continue one',
  })
  @IsOptional()
  @IsMongoId()
  conversationId?: string;

  @ApiPropertyOptional({
    description:
      'RAG: search my notes and answer from them (with [1] citations)',
  })
  @IsOptional()
  @IsBoolean()
  useNotes?: boolean;

  @ApiProperty({ example: 'My name is Abhi and I love biryani.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  message: string;
}
