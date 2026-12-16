import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

const money = { maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false };

export class DebtPersonDto {
  @ApiProperty({ example: 'Jagadesh' })
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name: string;

  @ApiPropertyOptional({ example: '+91 98765 43210' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;
}

export class CreateDebtDto {
  @ApiProperty({ enum: ['borrowed', 'lent'] })
  @IsIn(['borrowed', 'lent'])
  direction: 'borrowed' | 'lent';

  @ApiProperty({ type: DebtPersonDto })
  @ValidateNested()
  @Type(() => DebtPersonDto)
  person: DebtPersonDto;

  @ApiProperty({ example: 6000 })
  @IsNumber(money)
  @Min(0.01)
  @Max(1_000_000_000)
  amount: number;

  @ApiPropertyOptional({
    description: 'when the money changed hands (default now)',
  })
  @IsOptional()
  @IsISO8601()
  date?: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'give back / get back by; null = no date',
  })
  @IsOptional()
  @IsISO8601()
  dueAt?: string | null;

  @ApiPropertyOptional({ example: 'For the bike repair' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class UpdateDebtDto extends PartialType(CreateDebtDto) {}

export class DebtPaymentDto {
  @ApiProperty({ example: 2000 })
  @IsNumber(money)
  @Min(0.01)
  @Max(1_000_000_000)
  amount: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class ListDebtsQueryDto {
  @ApiPropertyOptional({ enum: ['open', 'settled', 'all'], default: 'open' })
  @IsOptional()
  @IsIn(['open', 'settled', 'all'])
  status?: 'open' | 'settled' | 'all';

  @ApiPropertyOptional({ description: 'only this person (name)' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  person?: string;
}

/** 🍽️ Split a bill I paid: each friend owes me their share. */
export class SplitBillDto {
  @ApiProperty({ example: 1200 })
  @IsNumber(money)
  @Min(0.01)
  @Max(100_000_000)
  total: number;

  @ApiProperty({ type: [DebtPersonDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => DebtPersonDto)
  people: DebtPersonDto[];

  @ApiPropertyOptional({
    default: true,
    description: 'I had a share too (split between me + them)',
  })
  @IsOptional()
  @IsBoolean()
  includeMe?: boolean;

  @ApiPropertyOptional({
    default: true,
    description: 'log my share in Expenses',
  })
  @IsOptional()
  @IsBoolean()
  logMyShare?: boolean;

  @ApiPropertyOptional({ example: 'Food' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  category?: string;

  @ApiPropertyOptional({ example: 'Dinner at Paradise' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  date?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsISO8601()
  dueAt?: string | null;
}
