import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { GP_WEIGHTS, systemClock } from '@boro/learning-engine';
import { AuthResponse, CompleteSessionResponse, CreateSessionResponse } from '@boro/schemas';
import {
  SEED_IDS,
  createDb,
  learnerGpBySource,
  seedCheckpointUnit,
  seedMvp,
  type CheckpointFixture,
  type Database,
} from '@boro/db';
import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { IdempotencyInterceptor } from '../common/interceptors/idempotency.interceptor.js';
import { MemoryIdempotencyStore } from '../common/interceptors/memory-idempotency.store.js';
import { AuthController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { LearnController } from '../modules/learn/learn.controller.js';
import { LearnService } from '../modules/learn/learn.service.js';
import { LEARN_SERVICE } from '../modules/learn/learn.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/** T-034 · the unit checkpoint through `complete` (`02 §8.2`, GQ25), real Postgres. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('checkpoint.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

describeDb('T-034 · unit checkpoint', () => {
  let db: Database;
  let app: NestFastifyApplication;
  let token = '';
  let userId = '';
  let fx: CheckpointFixture;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
    @Module({
      controllers: [AuthController, LearnController],
      providers: [
        {
          provide: AUTH_SERVICE,
          useFactory: (): AuthService =>
            new AuthService(
              db,
              systemClock(() => Date.now()),
              createTokenIssuer({ privateKeyPem: TEST_PRIVATE_KEY_PEM, accessTtlSeconds: 900 }),
              null,
              { refreshTtlSeconds: 90 * 24 * 3600 },
            ),
        },
        AuthGuard,
        OptionalAuthGuard,
        {
          provide: LEARN_SERVICE,
          useFactory: (): LearnService =>
            new LearnService(
              db,
              systemClock(() => Date.now()),
            ),
        },
        { provide: MemoryIdempotencyStore, useFactory: () => new MemoryIdempotencyStore() },
        {
          provide: APP_INTERCEPTOR,
          useFactory: (store: MemoryIdempotencyStore): IdempotencyInterceptor =>
            new IdempotencyInterceptor(store),
          inject: [MemoryIdempotencyStore],
        },
      ],
    })
    class TestModule {}
    const moduleRef = await Test.createTestingModule({ imports: [TestModule] }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalFilters(new ProblemFilter('https://boroeilish.com/problems'));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    fx = await seedCheckpointUnit(db, { unitId: SEED_IDS.unit });
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  let ip = 0;
  beforeEach(async () => {
    ip += 1;
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: `10.34.${Math.floor(ip / 250)}.${ip % 250}`,
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    const body = AuthResponse.parse(res.json());
    token = body.tokens.accessToken;
    userId = body.user.id;
  });

  const headers = (): Record<string, string> => ({
    'content-type': 'application/json',
    authorization: `Bearer ${token}`,
    'idempotency-key': randomUUID(),
  });

  async function open(): Promise<CreateSessionResponse> {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/learn/lesson-sessions',
      headers: headers(),
      payload: {
        lessonId: fx.checkpointId,
        mode: 'normal',
        clientStartedAt: new Date().toISOString(),
        tzOffsetMinutes: 360,
      },
    });
    expect(res.statusCode, res.body).toBe(201);
    return CreateSessionResponse.parse(res.json());
  }

  async function answer(sessionId: string, itemId: string, right: boolean, attemptNo: number) {
    const res = await app.inject({
      method: 'POST',
      url: `/v1/learn/lesson-sessions/${sessionId}/answers`,
      headers: headers(),
      payload: {
        itemId,
        answer: { kind: 'option', optionId: right ? 'a' : 'b' },
        elapsedMs: 2400,
        attemptNo,
        usedHint: false,
        usedExplain: false,
        clientTs: new Date().toISOString(),
        tzOffsetMinutes: 360,
      },
    });
    expect(res.statusCode, res.body).toBe(201);
  }

  /** The GQ23 walk: first attempts, then each miss again until it is right; then complete. */
  async function run(firstTry: readonly boolean[]): Promise<CompleteSessionResponse> {
    const s = await open();
    const items = s.items.map((i) => i.itemId);
    for (const [i, id] of items.entries()) await answer(s.sessionId, id, firstTry[i] !== false, 1);
    for (const [i, id] of items.entries()) {
      if (firstTry[i] === false) await answer(s.sessionId, id, true, 2);
    }
    const res = await app.inject({
      method: 'POST',
      url: `/v1/learn/lesson-sessions/${s.sessionId}/complete`,
      headers: headers(),
      payload: {
        clientCompletedAt: new Date().toISOString(),
        tzOffsetMinutes: 360,
        // The client's summary — the server scores from what it recorded (P36).
        answers: [
          { itemId: items[0], correct: true, attempts: 1, elapsedMs: 2400, skillKey: 'vocabulary' },
        ],
      },
    });
    expect(res.statusCode, res.body).toBe(200);
    return CompleteSessionResponse.parse(res.json());
  }

  it('serves the checkpoint items in authoring order', async () => {
    const s = await open();
    expect(s.items.map((i) => i.itemId)).toEqual(fx.itemIds);
  });

  const checkpointGp = async (): Promise<number> =>
    (await learnerGpBySource(db, userId))['checkpoint'] ?? 0;

  it('passes at 3 of 4 first tries (75%) and pays the checkpoint GP once', async () => {
    const first = await run([true, true, true, false]);
    expect(first.checkpoint).toEqual({ scorePercent: 75, passed: true, repairLessonIds: [] });
    expect(await checkpointGp()).toBe(GP_WEIGHTS.checkpoint);

    const again = await run([true, true, true, true]);
    expect(again.checkpoint).toMatchObject({ scorePercent: 100, passed: true });
    expect(await checkpointGp()).toBe(GP_WEIGHTS.checkpoint);
  });

  it('fails at 2 of 4, moves on anyway, and offers the lessons teaching the misses', async () => {
    // Missed: item 1 (word 0, teachA) and item 3 (word 2, teachB).
    const res = await run([false, true, false, true]);
    expect(res.checkpoint).toMatchObject({ scorePercent: 50, passed: false });
    // One miss each: tie broken by teaching order. teachC covers no miss.
    expect(res.checkpoint?.repairLessonIds).toEqual([fx.teachA, fx.teachB]);
    expect(await checkpointGp()).toBe(0);
  });

  it('a later pass after a fail pays the GP the fail did not', async () => {
    expect((await run([false, false, false, true])).checkpoint?.passed).toBe(false);
    expect(await checkpointGp()).toBe(0);
    expect((await run([true, true, true, true])).checkpoint?.passed).toBe(true);
    expect(await checkpointGp()).toBe(GP_WEIGHTS.checkpoint);
  });
});
