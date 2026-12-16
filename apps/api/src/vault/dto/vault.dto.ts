import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  VAULT_FOLDERS,
  type VaultFolder,
} from '../schemas/vault-document.schema';

export class CreateVaultDocDto {
  @ApiProperty({ example: 'PAN card' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title: string;

  @ApiPropertyOptional({ enum: VAULT_FOLDERS, default: 'Other' })
  @IsOptional()
  @IsIn(VAULT_FOLDERS)
  folder?: VaultFolder;

  @ApiPropertyOptional({
    example: 'ABCDE1234F',
    description: 'stored ENCRYPTED',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  number?: string;

  @ApiPropertyOptional({ description: 'stored ENCRYPTED' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ example: '2020-05-01', nullable: true })
  @IsOptional()
  @IsISO8601()
  issuedAt?: string | null;

  @ApiPropertyOptional({
    example: '2030-05-01',
    nullable: true,
    description: 'expiry → reminders',
  })
  @IsOptional()
  @IsISO8601()
  expiresAt?: string | null;
}

export class UpdateVaultDocDto extends PartialType(CreateVaultDocDto) {}
