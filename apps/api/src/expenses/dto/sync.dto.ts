import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/** One bank alert, as the Gmail script / SMS forwarder sends it. */
export class SyncMessageDto {
  @ApiPropertyOptional({
    description: 'Gmail message id / SMS id (used to never add it twice)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  id?: string;

  @ApiPropertyOptional({ example: 'alerts@hdfcbank.net' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  subject?: string;

  @ApiProperty({
    example:
      'Rs.349.00 debited from a/c **1234 to VPA swiggy@icici on 15-12-26…',
  })
  @IsString()
  @MaxLength(5000)
  body: string;

  @ApiPropertyOptional({ description: 'when the alert arrived (default: now)' })
  @IsOptional()
  @IsISO8601()
  date?: string;
}

export class SyncAlertsDto {
  @ApiPropertyOptional({ enum: ['gmail', 'sms'], default: 'gmail' })
  @IsOptional()
  @IsIn(['gmail', 'sms'])
  source?: 'gmail' | 'sms';

  @ApiProperty({ type: [SyncMessageDto] })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SyncMessageDto)
  messages: SyncMessageDto[];
}

/** 📱 one SMS from MacroDroid — sent as a simple form (from=…&body=…) so any text is safe */
export class SyncSmsDto {
  @ApiPropertyOptional({ example: 'VM-HDFCBK' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  from?: string;

  @ApiProperty()
  @IsString()
  @MaxLength(2000)
  body: string;
}
