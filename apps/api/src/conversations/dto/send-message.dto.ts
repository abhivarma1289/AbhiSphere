import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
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

  @ApiProperty({ example: 'My name is Abhi and I love biryani.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  message: string;
}
