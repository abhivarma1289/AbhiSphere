import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** One reviewed statement row the user chose to import. */
export class ImportExpenseItemDto {
  @ApiProperty({ example: '2026-12-03' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string;

  @ApiPropertyOptional({
    example: '18:45',
    description: 'only if the statement shows it',
  })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  time?: string;

  @ApiProperty({ example: 349 })
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0.01)
  @Max(1_000_000_000)
  amount: number;

  @ApiProperty({ enum: ['debit', 'credit'] })
  @IsIn(['debit', 'credit'])
  type: 'debit' | 'credit';

  @ApiProperty({ example: 'Food' })
  @IsString()
  @MaxLength(30)
  category: string;

  @ApiPropertyOptional({ example: 'Swiggy' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  merchant?: string;

  @ApiPropertyOptional({ example: 'UPI payment' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class ImportExpensesDto {
  @ApiProperty({ type: [ImportExpenseItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(600)
  @ValidateNested({ each: true })
  @Type(() => ImportExpenseItemDto)
  items: ImportExpenseItemDto[];

  @ApiPropertyOptional({
    example: 'HDFC Savings',
    description: 'the bank / card this statement is from',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  account?: string;
}

/** multipart field next to the file */
export class ParseStatementDto {
  @ApiPropertyOptional({
    description:
      'PDF password, if the statement has one (used once, never stored)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  password?: string;
}
