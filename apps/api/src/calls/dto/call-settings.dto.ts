import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, Matches } from 'class-validator';

export class CallSettingsDto {
  @ApiPropertyOptional({
    example: '+919876543210',
    description: 'your mobile, with country code — empty to remove',
  })
  @IsOptional()
  @Matches(/^(\+[1-9]\d{7,14})?$/, {
    message: 'Phone must look like +919876543210',
  })
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  tasks?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  debts?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  vault?: boolean;
}
