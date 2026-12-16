import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TasksService } from './tasks.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { ListTasksQueryDto } from './dto/list-tasks-query.dto';

// `req: any` is replaced by a typed @CurrentUser() decorator in step 0.2.
@ApiTags('tasks')
@ApiBearerAuth('firebase') // swagger security name from swagger.ts
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Post()
  create(@Req() req: any, @Body() dto: CreateTaskDto) {
    return this.tasks.create(req.user.uid, dto);
  }

  @Get()
  list(@Req() req: any, @Query() query: ListTasksQueryDto) {
    return this.tasks.findAll(req.user.uid, query);
  }

  // ParseObjectIdPipe → 400 for malformed ids instead of a Mongo CastError (500).
  @Get(':id')
  get(@Req() req: any, @Param('id', ParseObjectIdPipe) id: string) {
    return this.tasks.findOne(req.user.uid, id);
  }

  @Put(':id')
  update(
    @Req() req: any,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.tasks.update(req.user.uid, id, dto);
  }

  @Delete(':id')
  remove(@Req() req: any, @Param('id', ParseObjectIdPipe) id: string) {
    return this.tasks.remove(req.user.uid, id);
  }
}
