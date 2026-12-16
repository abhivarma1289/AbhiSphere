/**
 * Step 0.1 — proves the mass-assignment attack is blocked.
 *
 * Layer 1 (HTTP): the global ValidationPipe rejects unknown fields like `userId`.
 * Layer 2 (service): even if bad input got through, update() only copies allowed fields.
 *
 * No real Mongo or Firebase: the service/model are mocked and a tiny middleware
 * fakes the logged-in user.
 */
import { INestApplication } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { NextFunction, Request, Response } from 'express';
import { createValidationPipe } from '../common/validation';
import { Task } from './schemas/task.schema';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';
import { UpdateTaskDto } from './dto/update-task.dto';

const ATTACKER = 'attacker-uid';
const TASK_ID = '64b7f0c2a1b2c3d4e5f60718'; // valid ObjectId format

describe('Tasks API validation (HTTP layer)', () => {
  let app: INestApplication<App>;
  const http = () => app.getHttpServer();
  const service = {
    create: jest.fn().mockResolvedValue({}),
    findAll: jest.fn().mockResolvedValue({ items: [] }),
    findOne: jest.fn().mockResolvedValue({}),
    update: jest.fn().mockResolvedValue({}),
    remove: jest.fn().mockResolvedValue({ ok: true }),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TasksController],
      providers: [
        { provide: TasksService, useValue: service },
        { provide: APP_PIPE, useFactory: createValidationPipe },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    // Fake auth: pretend the Firebase middleware already identified the user.
    app.use((req: Request, _res: Response, next: NextFunction) => {
      (req as Request & { user: { uid: string } }).user = { uid: ATTACKER };
      next();
    });
    await app.init();
  });

  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  it('rejects an update that tries to change the owner (userId)', async () => {
    const res = await request(http())
      .put(`/tasks/${TASK_ID}`)
      .send({ title: 'gotcha', userId: 'victim-uid' });

    expect(res.status).toBe(400);
    expect((res.body as { message: string[] }).message).toContain(
      'property userId should not exist',
    );
    expect(service.update).not.toHaveBeenCalled();
  });

  it('rejects wrong types and invalid enums on create', async () => {
    const res = await request(http())
      .post('/tasks')
      .send({ title: 12345, priority: 'banana' });

    expect(res.status).toBe(400);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('accepts a valid create', async () => {
    const res = await request(http())
      .post('/tasks')
      .send({ title: 'Buy milk', priority: 'high' });

    expect(res.status).toBe(201);
    expect(service.create).toHaveBeenCalledWith(
      ATTACKER,
      expect.objectContaining({ title: 'Buy milk', priority: 'high' }),
    );
  });

  it('returns 400 (not 500) for a malformed id', async () => {
    const res = await request(http()).get('/tasks/not-an-id');
    expect(res.status).toBe(400);
    expect(service.findOne).not.toHaveBeenCalled();
  });

  it('converts and validates query params', async () => {
    await request(http()).get('/tasks?page=2&limit=10&status=done').expect(200);
    expect(service.findAll).toHaveBeenCalledWith(ATTACKER, {
      page: 2, // number, not "2"
      limit: 10,
      status: 'done',
    });

    await request(http()).get('/tasks?limit=5000').expect(400);
  });
});

describe('TasksService.update (defense in depth)', () => {
  it('never writes fields outside the allow-list, even if the DTO contains them', async () => {
    const exec = { lean: jest.fn().mockResolvedValue({ _id: TASK_ID }) };
    const model = { findOneAndUpdate: jest.fn().mockReturnValue(exec) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        TasksService,
        { provide: getModelToken(Task.name), useValue: model },
      ],
    }).compile();
    const service = moduleRef.get(TasksService);

    // Simulate validation being bypassed: a DTO smuggling userId and createdAt.
    const evilDto = {
      title: 'gotcha',
      userId: 'victim-uid',
      createdAt: new Date(0),
    } as unknown as UpdateTaskDto;

    await service.update(ATTACKER, TASK_ID, evilDto);

    const [filter, updateArg] = model.findOneAndUpdate.mock.calls[0] as [
      unknown,
      unknown,
    ];
    expect(filter).toEqual({ _id: TASK_ID, userId: ATTACKER }); // ownership filter
    expect(updateArg).toEqual({ $set: { title: 'gotcha' } }); // nothing else
  });
});
