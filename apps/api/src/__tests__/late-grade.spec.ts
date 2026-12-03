import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DEFAULT_SRS, replayReviews, systemClock, type Rating } from '@boro/learning-engine';
import { AuthResponse, CreateSessionResponse, GradeCardResponse } from '@boro/schemas';
import {
  SEED_IDS,
  createDb,
  findLearnerCard,
  learnerCards,
  learnerRewardTotals,
  loadCardReviewLog,
  seedMvp,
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
import { GradeService } from '../modules/review/grade.service.js';
import { ReviewController } from '../modules/review/review.controller.js';
import { ReviewService } from '../modules/review/review.service.js';
import { GRADE_SERVICE, REVIEW_SERVICE } from '../modules/review/review.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/**
 * T-032b against a real Postgres: a grade done BEFORE the card's latest review — an
 * offline grade synced after an online one — is slotted into the log and the card
 * is replayed from it (`05 §8.3`), instead of being refused as "not due".
 *
 * The lesson routes keep the real clock; the grade service runs on a clock the test
 * moves forward, so the card's reviews can be days apart.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('late-grade.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

const DAY = 86_400_000;
let LEARNER = '';
let TOKEN = '';
let ahead = 0;
let ipCounter = 0;
const freshIp = (): string => {
  ipCounter += 1;
  return `10.11.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
};

async function buildApp(db: Database): Promise<NestFastifyApplication> {
  const real = systemClock(() => Date.now());
  @Module({
    controllers: [AuthController, LearnController, ReviewController],
    providers: [
      {
        provide: AUTH_SERVICE,
        useFactory: (): AuthService =>
          new AuthService(
            db,
            real,
            createTokenIssuer({ privateKeyPem: TEST_PRIVATE_KEY_PEM, accessTtlSeconds: 900 }),
            null,
            { refreshTtlSeconds: 90 * 24 * 3600 },
          ),
      },
      { provide: LEARN_SERVICE, useFactory: (): LearnService => new LearnService(db, real) },
      { provide: REVIEW_SERVICE, useFactory: (): ReviewService => new ReviewService(db, real) },
      {
        provide: GRADE_SERVICE,
        useFactory: (): GradeService =>
          new GradeService(
            db,
            systemClock(() => Date.now() + ahead),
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

const headers = (key?: string): Record<string, string> => ({
  'content-type': 'application/json',
  authorization: `Bearer ${TOKEN}`,
  ...(key !== undefined ? { 'idempotency-key': key } : {}),
});

const answer = (optionId: string, clientTsMs: number) => ({
  itemId: SEED_IDS.completableExercise,
  answer: { kind: 'option', optionId },
  elapsedMs: 2400,
  attemptNo: 1,
  usedHint: false,
  usedExplain: false,
  clientTs: new Date(clientTsMs).toISOString(),
  tzOffsetMinutes: 360,
});

describeDb('T-032b · a late grade is slotted into the review log', () => {
  let db: Database;
  let app: NestFastifyApplication;
  let t0 = 0;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 4 });
    await seedMvp(db);
    app = await buildApp(db);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  /** A guest who answered the seeded item in a lesson at t0: a card with one review. */
  beforeEach(async () => {
    ahead = 0;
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

    t0 = Date.now();
    const created = await app.inject({
      method: 'POST',
      url: '/v1/learn/lesson-sessions',
      headers: headers(randomUUID()),
      payload: {
        lessonId: SEED_IDS.completableLesson,
        mode: 'normal',
        clientStartedAt: new Date(t0).toISOString(),
        tzOffsetMinutes: 360,
      },
    });
    const { sessionId } = CreateSessionResponse.parse(created.json());
    const answered = await app.inject({
      method: 'POST',
      url: `/v1/learn/lesson-sessions/${sessionId}/answers`,
      headers: headers(randomUUID()),
      payload: answer('a', t0),
    });
    expect(answered.statusCode, answered.body).toBe(201);
  });

  const cardId = async (): Promise<string> => {
    const id = (await learnerCards(db, LEARNER))[0]?.id;
    if (id === undefined) throw new Error('no card');
    return id;
  };

  /** Grades on a server clock `daysAhead` days on, as done at `clientTsMs`. */
  const gradeAt = (id: string, daysAhead: number, clientTsMs: number, key = randomUUID()) => {
    ahead = daysAhead * DAY;
    return app.inject({
      method: 'POST',
      url: `/v1/review/cards/${id}/grade`,
      headers: headers(key),
      payload: answer('a', clientTsMs),
    });
  };

  it('replays the card from its log with the late review in place', async () => {
    const id = await cardId();
    const online = await gradeAt(id, 3, t0 + 3 * DAY);
    expect(online.statusCode, online.body).toBe(200);

    // Done offline on day 1 — due then — and synced on day 4, after the day-3 grade.
    const late = await gradeAt(id, 4, t0 + DAY);
    expect(late.statusCode, late.body).toBe(200);
    const body = GradeCardResponse.parse(late.json());

    const log = await loadCardReviewLog(db, LEARNER, id);
    expect(log?.reviews.map((r) => Date.parse(r.reviewedAt))).toEqual([
      expect.any(Number),
      t0 + DAY,
      t0 + 3 * DAY,
    ]);
    // The stored card IS the log, replayed in (reviewedAt, id) order (`05 §8.3`).
    const replayed = replayReviews(
      Date.parse(log!.createdAt),
      log!.reviews.map((r) => ({
        rating: r.rating as Rating,
        reviewedAt: Date.parse(r.reviewedAt),
        sequence: r.id,
      })),
      { ...DEFAULT_SRS, enableFuzz: false },
    );
    const card = await findLearnerCard(db, LEARNER, id);
    expect(card).toMatchObject({ state: replayed.state, reps: 3, lapses: replayed.lapses });
    // `real` columns: float4 precision.
    expect(card!.stability).toBeCloseTo(replayed.stability, 4);
    expect(card!.difficulty).toBeCloseTo(replayed.difficulty, 4);
    expect(Date.parse(card!.dueAt!)).toBe(replayed.due);
    expect(Date.parse(card!.lastReviewAt!)).toBe(t0 + 3 * DAY);
    // The response describes the card as it now stands, not the late review alone.
    expect(Date.parse(body.card.lastReviewedAt!)).toBe(t0 + 3 * DAY);
    expect(body.card.reps).toBe(3);

    // The late review still earns, on the day it was done; every ledger matches.
    expect(body.xpAwarded).toBeGreaterThan(0);
    const totals = await learnerRewardTotals(db, LEARNER);
    expect(totals.xpEvents).toBe(totals.xpTotal);
    expect(totals.gpEvents).toBe(totals.treeGp);
  });

  it('refuses a late grade from before the card fell due, and records nothing', async () => {
    const id = await cardId();
    expect((await gradeAt(id, 3, t0 + 3 * DAY)).statusCode).toBe(200);

    const early = await gradeAt(id, 4, t0 + 60_000); // the card was due minutes after t0
    expect(early.statusCode, early.body).toBe(409);
    expect(early.json()).toMatchObject({ code: 'SRS_CARD_NOT_DUE' });
    expect((await loadCardReviewLog(db, LEARNER, id))?.reviews).toHaveLength(2);
  });

  it('replays a repeated late grade instead of slotting it twice', async () => {
    const id = await cardId();
    expect((await gradeAt(id, 3, t0 + 3 * DAY)).statusCode).toBe(200);
    const key = randomUUID();
    const first = await gradeAt(id, 4, t0 + DAY, key);
    const again = await gradeAt(id, 4, t0 + DAY, key);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual(first.json());
    expect((await loadCardReviewLog(db, LEARNER, id))?.reviews).toHaveLength(3);
  });
});
