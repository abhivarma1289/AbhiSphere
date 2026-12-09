import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';

/** Extra form field sent with the recording. */
export class VoiceNoteDto {
  @ApiPropertyOptional({
    example: 'te-IN',
    description: 'Language the user speaks (BCP-47)',
  })
  @IsOptional()
  @Matches(/^[a-z]{2,3}(-[A-Z]{2})?$/, {
    message: 'lang must look like "en-IN"',
  })
  lang?: string;
}
