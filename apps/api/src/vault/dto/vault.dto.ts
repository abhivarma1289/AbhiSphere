import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { VAULT_FOLDERS } from '../schemas/vault-document.schema';

export class CreateVaultDocDto {
  @ApiProperty({ example: 'PAN card' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title: string;

  @ApiPropertyOptional({
    example: 'Identity',
    default: 'Other',
    description: `one of ${VAULT_FOLDERS.join(', ')} — or a folder you made`,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  folder?: string;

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

export class VaultFolderDefDto {
  @ApiProperty({ example: 'Pets' })
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  name: string;

  @ApiProperty({ example: '🐶', description: 'the folder logo — one emoji' })
  @IsString()
  @MinLength(1)
  @MaxLength(16)
  emoji: string;
}

export class VaultFoldersDto {
  @ApiProperty({ type: [VaultFolderDefDto] })
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => VaultFolderDefDto)
  folders: VaultFolderDefDto[];
}
