import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { systemClock } from '@boro/learning-engine';
import {
  AchievementsResponse,
  AuthResponse,
  CompleteSessionResponse,
  CreateSessionResponse,
} from '@boro/schemas';
import { SEED_IDS, createDb, learnerRewardTotals, seedMvp, type Database } from '@boro/db';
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
import { AchievementsController } from '../modules/achievements/achievements.controller.js';
import { AchievementsService } from '../modules/achievements/achievements.service.js';
import { ACHIEVEMENTS_SERVICE } from '../modules/achievements/achievements.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/**
 * T-039 against a real Postgres: a perfect first lesson unlocks `first-catch` and
 * `flawless` (migration 0010), pays their pearls once, and the list shows them.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('achievements.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

const TZ = 360;
let LEARNER = '';
let TOKEN = '';
let ipCounter = 0;
const freshIp = (): string => {
  ipCounter += 1;
  return `10.7.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
};

async function buildApp(db: Database): Promise<NestFastifyApplication> {
  @Module({
    controllers: [AuthController, LearnController, AchievementsController],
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
      {
        provide: ACHIEVEMENTS_SERVICE,
        useFactory: (): AchievementsService =>
          new AchievementsService(
            db,
            systemClock(() => Date.now()),
          ),
      },
      {
        provide: LEARN_SERVICE,
        useFactory: (a: AchievementsService): LearnService =>
          new LearnService(
            db,
            systemClock(() => Date.now()),
            a,
          ),
        inject: [ACHIEVEMENTS_SERVICE],
      },
      AuthGuard,
      OptionalAuthGuard,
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
  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalFilters(new ProblemFilter('https://boroeilish.com/problems'));
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

const headers = (key?: string, token: string = TOKEN): Record<string, string> => ({
  'content-type': 'application/json',
  authorization: `Bearer ${token}`,
  ...(key !== undefined ? { 'idempotency-key': key } : {}),
});

describeDb('T-039 · achievements', () => {
  let db: Database;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 4 });
    await seedMvp(db);
    app = await buildApp(db);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: freshIp(),
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    const body = AuthResponse.parse(res.json());
    LEARNER = body.user.id;
    TOKEN = body.tokens.accessToken;
  });

  const list = async (): Promise<AchievementsResponse> => {
    const res = await app.inject({ method: 'GET', url: '/v1/achievements', headers: headers() });
    expect(res.statusCode, res.body).toBe(200);
    return AchievementsResponse.parse(res.json());
  };

  /** One perfect lesson: lessons 1, 27 XP, perfect 1 — completes the whole fixture pool. */
  async function perfectLesson(): Promise<CompleteSessionResponse> {
    const created = await app.inject({
      method: 'POST',
      url: '/v1/learn/lesson-sessions',
      headers: headers(randomUUID()),
      payload: {
        lessonId: SEED_IDS.completableLesson,
        mode: 'normal',
        clientStartedAt: new Date().toISOString(),
        tzOffsetMinutes: TZ,
      },
    });
    const { sessionId } = CreateSessionResponse.parse(created.json());
    await app.inject({
      method: 'POST',
      url: `/v1/learn/lesson-sessions/${sessionId}/answers`,
      headers: headers(randomUUID()),
      payload: {
        itemId: SEED_IDS.completableExercise,
        answer: { kind: 'option', optionId: 'a' },
        elapsedMs: 2400,
        attemptNo: 1,
        usedHint: false,
        usedExplain: false,
        clientTs: new Date().toISOString(),
        tzOffsetMinutes: TZ,
      },
    });
    const done = await app.inject({
      method: 'POST',
      url: `/v1/learn/lesson-sessions/${sessionId}/complete`,
      headers: headers(randomUUID()),
      payload: {
        clientCompletedAt: new Date().toISOString(),
        tzOffsetMinutes: TZ,
        answers: [
          {
            itemId: SEED_IDS.completableExercise,
            correct: true,
            attempts: 1,
            elapsedMs: 2400,
            skillKey: 'vocabulary',
          },
        ],
      },
    });
    expect(done.statusCode, done.body).toBe(200);
    return CompleteSessionResponse.parse(done.json());
  }

  it('lists the 20 v0.1 achievements, all locked, for a new learner', async () => {
    const res = await list();
    expect(res.achievements).toHaveLength(20);
    expect(res.achievements[0]).toMatchObject({
      key: 'first-catch',
      tier: 'bronze',
      rewardPearls: 10,
    });
    expect(res.achievements.every((a) => a.unlockedAt === null)).toBe(true);
  });

  it('unlocks first-catch and flawless on a perfect first lesson, and pays them once', async () => {
    const first = await perfectLesson();
    const unlocked = (await list()).achievements.filter((a) => a.unlockedAt !== null);
    expect(unlocked.map((a) => a.key).sort()).toEqual(['first-catch', 'flawless']);
    expect([...first.achievementsUnlocked].sort()).toEqual(unlocked.map((a) => a.id).sort());

    const totals = await learnerRewardTotals(db, LEARNER);
    // Lesson 2 + perfect 2 (07 §9.2) + 10 + 10 for the two achievements.
    expect(totals.walletPearls).toBe(24);
    expect(totals.walletPearls).toBe(totals.pearlTransactions);

    // A second perfect lesson unlocks nothing new and pays no achievement again.
    const second = await perfectLesson();
    expect(second.achievementsUnlocked).toEqual([]);
    expect((await learnerRewardTotals(db, LEARNER)).walletPearls).toBe(28);
  });

  it('401s without a token', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/achievements' });
    expect(res.statusCode).toBe(401);
  });
});
