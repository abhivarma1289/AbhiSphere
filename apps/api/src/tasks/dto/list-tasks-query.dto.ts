import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import type { TaskStatus } from '../schemas/task.schema';

export class ListTasksQueryDto {
  @ApiPropertyOptional({ enum: ['todo', 'doing', 'done'] })
  @IsOptional()
  @IsEnum(['todo', 'doing', 'done'])
  status?: TaskStatus;

  // Query strings are always strings ("2"); @Type converts them to numbers.
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
