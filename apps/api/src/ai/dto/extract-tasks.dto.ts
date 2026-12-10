import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class ExtractTasksDto {
  @ApiProperty({
    example:
      'Pay rent on Friday 6 pm, it is important. Also call the plumber tomorrow.',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(20000)
  text: string;
}
