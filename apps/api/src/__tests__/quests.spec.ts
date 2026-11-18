import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { systemClock } from '@boro/learning-engine';
import {
  AuthResponse,
  ClaimChestResponse,
  CreateSessionResponse,
  DailyQuestsResponse,
} from '@boro/schemas';
import {
  SEED_IDS,
  SEED_QUESTS,
  createDb,
  learnerRewardTotals,
  seedMvp,
  seedQuestFixtures,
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
import { QuestsController } from '../modules/quests/quests.controller.js';
import { QuestsService } from '../modules/quests/quests.service.js';
import { QUESTS_SERVICE } from '../modules/quests/quests.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/**
 * T-038b against a real Postgres: assignment on first read, progress derived from
 * the day (GQ20), and the chest — paid once, only when every quest is done.
 *
 * The fixture pool (two volume quests, one quality) is completable by one perfect
 * lesson, so the whole loop runs on the seeded one-item lesson.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('quests.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

const TZ = 360;
let LEARNER = '';
let TOKEN = '';
let ipCounter = 0;
const freshIp = (): string => {
  ipCounter += 1;
  return `10.8.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
};

async function buildApp(db: Database): Promise<NestFastifyApplication> {
  @Module({
    controllers: [AuthController, LearnController, QuestsController],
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
        provide: LEARN_SERVICE,
        useFactory: (): LearnService =>
          new LearnService(
            db,
            systemClock(() => Date.now()),
          ),
      },
      {
        provide: QUESTS_SERVICE,
        useFactory: (): QuestsService =>
          new QuestsService(
            db,
            systemClock(() => Date.now()),
          ),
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

describeDb('T-038b · daily quests and the chest', () => {
  let db: Database;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 4 });
    await seedMvp(db);
    await seedQuestFixtures(db);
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

  const today = async (): Promise<DailyQuestsResponse> => {
    const res = await app.inject({
      method: 'GET',
      url: `/v1/quests/today?tzOffsetMinutes=${TZ}`,
      headers: headers(),
    });
    expect(res.statusCode, res.body).toBe(200);
    return DailyQuestsResponse.parse(res.json());
  };

  const claim = (key: string | undefined) =>
    app.inject({
      method: 'POST',
      url: '/v1/quests/chest/claim',
      headers: headers(key),
      payload: { clientTs: new Date().toISOString(), tzOffsetMinutes: TZ },
    });

  /** One perfect lesson: lessons 1, 27 XP, perfect 1 — completes the whole fixture pool. */
  async function perfectLesson(): Promise<void> {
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
  }

  it('assigns three quests on the first read, and the same three thereafter', async () => {
    const first = await today();
    expect(first.quests).toHaveLength(3);
    expect(first.quests.every((q) => q.progress === 0)).toBe(true);
    expect(first.chest).toMatchObject({ claimable: false, claimed: false, rewardPearls: 15 });
    const again = await today();
    expect(again.quests.map((q) => q.id)).toEqual(first.quests.map((q) => q.id));
  });

  it('never serves a quest without both titles (I1)', async () => {
    const res = await today();
    expect(res.quests.every((q) => q.title.bn.length > 0 && q.title.en.length > 0)).toBe(true);
    // The untitled quest is only reachable through its user_quests row's quest id,
    // which the DTO does not expose — so count instead: the fixture has exactly three
    // titled quests, and all three were drawn.
    expect(res.quests).toHaveLength(3);
    expect(SEED_QUESTS.untitled).toBeDefined();
  });

  it('derives progress from the day, and opens the chest once (03 GM-8)', async () => {
    await today();
    await perfectLesson();
    const after = await today();
    expect(after.quests.every((q) => q.progress >= q.target)).toBe(true);
    expect(after.chest.claimable).toBe(true);

    const res = await claim(randomUUID());
    expect(res.statusCode, res.body).toBe(200);
    expect(ClaimChestResponse.parse(res.json())).toEqual({ pearls: 15, gpAwarded: 5 });

    const totals = await learnerRewardTotals(db, LEARNER);
    expect(totals.walletPearls).toBe(totals.pearlTransactions);
    expect(totals.treeGp).toBe(totals.gpEvents);

    const second = await claim(randomUUID());
    expect(second.statusCode).toBe(409);
    expect(second.json()).toMatchObject({ code: 'QUEST_ALREADY_CLAIMED' });
    expect(await learnerRewardTotals(db, LEARNER)).toEqual(totals);
    expect((await today()).chest).toMatchObject({ claimable: false, claimed: true });
  });

  it('refuses the chest while a quest is incomplete', async () => {
    await today();
    const res = await claim(randomUUID());
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: 'QUEST_NOT_COMPLETE' });
    expect((await learnerRewardTotals(db, LEARNER)).pearlTransactions).toBe(0);
  });

  it('404s a claim before any quest was assigned today', async () => {
    const res = await claim(randomUUID());
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'QUEST_NOT_ASSIGNED' });
  });

  it('requires an Idempotency-Key on the claim and a token on both routes', async () => {
    expect((await claim(undefined)).statusCode).toBe(400);
    const res = await app.inject({ method: 'GET', url: `/v1/quests/today?tzOffsetMinutes=${TZ}` });
    expect(res.statusCode).toBe(401);
  });
});
