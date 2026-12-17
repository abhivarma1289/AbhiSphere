import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  ValidateNested,
  IsBoolean,
} from 'class-validator';

class PushKeysDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  p256dh: string;

  @ApiProperty()
  @IsString()
  @MaxLength(100)
  auth: string;
}

/** what the browser's pushManager.subscribe() gives us */
export class SubscribeDto {
  @ApiProperty()
  @IsUrl({ protocols: ['https'], require_tld: true })
  @MaxLength(1000)
  endpoint: string;

  @ApiProperty({ type: PushKeysDto })
  @ValidateNested()
  @Type(() => PushKeysDto)
  keys: PushKeysDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  userAgent?: string;
}

export class UnsubscribeDto {
  @ApiProperty()
  @IsString()
  @MaxLength(1000)
  endpoint: string;
}

/** a button on the notification */
export class CallStyleDto {
  @ApiProperty()
  @IsString()
  @MaxLength(1000)
  endpoint: string;

  @ApiProperty()
  @IsBoolean()
  on: boolean;
}

export class ReminderActionDto {
  @ApiProperty()
  @IsString()
  @MaxLength(500)
  token: string;

  @ApiProperty({ enum: ['done', 'snooze'] })
  @IsIn(['done', 'snooze'])
  action: 'done' | 'snooze';
}
