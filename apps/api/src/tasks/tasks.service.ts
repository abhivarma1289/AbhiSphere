import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, FilterQuery } from 'mongoose';
import { Task, TaskDocument } from './schemas/task.schema';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { ListTasksQueryDto } from './dto/list-tasks-query.dto';

@Injectable()
export class TasksService {
  constructor(
    @InjectModel(Task.name) private readonly taskModel: Model<TaskDocument>,
  ) {}

  async create(userId: string, dto: CreateTaskDto) {
    const doc = await this.taskModel.create({
      userId,
      title: dto.title,
      description: dto.description,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
      priority: dto.priority ?? 'medium',
    });
    return doc;
  }

  async findAll(userId: string, query: ListTasksQueryDto) {
    const filter: FilterQuery<TaskDocument> = { userId };
    if (query.status) filter.status = query.status;

    // Already validated + converted to numbers by ListTasksQueryDto.
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.taskModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.taskModel.countDocuments(filter),
    ]);
    return { items, page, limit, total };
  }

  async findOne(userId: string, id: string) {
    const doc = await this.taskModel.findOne({ _id: id, userId }).lean();
    if (!doc) throw new NotFoundException('Task not found');
    return doc;
  }

  async update(userId: string, id: string, dto: UpdateTaskDto) {
    // Copy ONLY the fields a user may change — never spread client input into a DB write.
    // Even if validation were misconfigured, userId/createdAt/_id can't be touched here.
    const update: Partial<
      Pick<Task, 'title' | 'description' | 'dueDate' | 'priority' | 'status'>
    > = {};
    if (dto.title !== undefined) update.title = dto.title;
    if (dto.description !== undefined) update.description = dto.description;
    if (dto.dueDate !== undefined) update.dueDate = new Date(dto.dueDate);
    if (dto.priority !== undefined) update.priority = dto.priority;
    if (dto.status !== undefined) update.status = dto.status;

    const doc = await this.taskModel
      .findOneAndUpdate({ _id: id, userId }, { $set: update }, { new: true })
      .lean();
    if (!doc) throw new NotFoundException('Task not found');
    return doc;
  }

  async remove(userId: string, id: string) {
    const res = await this.taskModel.deleteOne({ _id: id, userId });
    if (res.deletedCount === 0) throw new NotFoundException('Task not found');
    return { ok: true };
  }
}
