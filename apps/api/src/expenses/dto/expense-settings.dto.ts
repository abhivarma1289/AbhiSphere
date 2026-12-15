import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CustomCategoryDto {
  @ApiProperty({ example: 'Pets' })
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  name: string;

  @ApiPropertyOptional({ example: '🐶' })
  @IsOptional()
  @IsString()
  @MaxLength(16) // an emoji can be several characters
  emoji?: string;

  @ApiPropertyOptional({ enum: ['debit', 'credit', 'both'], default: 'debit' })
  @IsOptional()
  @IsIn(['debit', 'credit', 'both'])
  type?: 'debit' | 'credit' | 'both';
}

/** Replaces my custom categories and/or accounts (send only what changed). */
export class UpdateExpenseSettingsDto {
  @ApiPropertyOptional({ type: [CustomCategoryDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => CustomCategoryDto)
  categories?: CustomCategoryDto[];

  @ApiPropertyOptional({ example: ['HDFC Savings', 'ICICI Credit Card'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  accounts?: string[];
}
