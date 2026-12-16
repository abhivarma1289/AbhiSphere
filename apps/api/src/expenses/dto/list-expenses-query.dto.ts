import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  Matches,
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

  @ApiPropertyOptional({
    description: 'Only this bank / account ("" = entries without one)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  account?: string;
}

export class TrendQueryDto extends ExpenseRangeQueryDto {
  @ApiPropertyOptional({
    example: '+05:30',
    description: "the user's UTC offset — months are counted in it",
  })
  @IsOptional()
  @Matches(/^[+-](0\d|1[0-4]):[0-5]\d$/)
  tz?: string;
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

  @ApiPropertyOptional({ enum: ['newest', 'highest'], default: 'newest' })
  @IsOptional()
  @IsIn(['newest', 'highest'])
  sort?: 'newest' | 'highest';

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
