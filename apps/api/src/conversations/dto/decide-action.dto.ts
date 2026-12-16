import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

/** The user's answer to a proposal card. */
export class DecideActionDto {
  @ApiProperty({ enum: ['save', 'cancel'] })
  @IsIn(['save', 'cancel'])
  decision: 'save' | 'cancel';
}
