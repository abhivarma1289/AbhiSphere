import { Body, Controller, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AiService } from './ai.service';
import { TransformDto } from './dto/transform.dto';

@ApiTags('ai')
@ApiBearerAuth('firebase')
@Controller('ai')
export class AiController {
  // TODO 6: inject AiService
  //   (it's a class, so NO @Inject(...) needed — compare with TasksController)
  constructor(private readonly ai: AiService) {}

  // TODO 7: POST /ai/transform
  //   - decorator: @Post('transform')
  //   - parameter: @Body() dto: TransformDto
  //   - call this.ai.transform(dto.operation, dto.text, { tone: dto.tone, language: dto.language })
  //   - return its result

  @Post('transform')
  async transform(@Body() dto: TransformDto) {
    return this.ai.transform(dto.operation, dto.text, {
      tone: dto.tone,
      language: dto.language,
    });
  }
}
