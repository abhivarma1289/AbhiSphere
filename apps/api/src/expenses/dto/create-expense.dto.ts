import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { ExpenseType } from '../schemas/expense.schema';

export class CreateExpenseDto {
  @ApiProperty({ example: 250, description: 'always positive' })
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0.01)
  @Max(1_000_000_000)
  amount: number;

  @ApiPropertyOptional({ enum: ['debit', 'credit'], default: 'debit' })
  @IsOptional()
  @IsIn(['debit', 'credit'])
  type?: ExpenseType;

  @ApiPropertyOptional({ example: 'Food', default: 'Other' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  category?: string;

  @ApiPropertyOptional({ example: 'Lunch with Ravi' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiPropertyOptional({
    example: 'Swiggy',
    description: 'who got / sent the money',
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  merchant?: string;

  @ApiPropertyOptional({
    example: '2026-12-15T07:30:00.000Z',
    description: 'default = now',
  })
  @IsOptional()
  @IsISO8601()
  date?: string;

  @ApiPropertyOptional({
    description: 'true = only the day is known (no time)',
  })
  @IsOptional()
  @IsBoolean()
  noTime?: boolean;

  @ApiPropertyOptional({
    example: 'HDFC Savings',
    description: 'which bank / card',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  account?: string;

  @ApiPropertyOptional({ example: 'INR', default: 'INR' })
  @IsOptional()
  @IsIn(['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'])
  currency?: string;
}
