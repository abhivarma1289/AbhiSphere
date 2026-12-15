import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * A time range — the APP sends the start/end of the month in the user's own timezone,
 * so "December" means December where the user is.
 */
export class ExpenseRangeQueryDto {
  @ApiPropertyOptional({ description: 'From this time (inclusive)' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ description: 'Up to this time (exclusive)' })
  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class ListExpensesQueryDto extends ExpenseRangeQueryDto {
  @ApiPropertyOptional({ enum: ['debit', 'credit'] })
  @IsOptional()
  @IsIn(['debit', 'credit'])
  type?: 'debit' | 'credit';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  category?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 200, minimum: 1, maximum: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}
