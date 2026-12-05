import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { MAX_CLIENT_LAG_MS, systemClock } from '@boro/learning-engine';
import { AuthResponse, CreateSessionResponse, GradeCardResponse } from '@boro/schemas';
import {
  SEED_IDS,
  createDb,
  learnerCards,
  learnerMistakes,
  learnerReviews,
  learnerRewardTotals,
  seedMvp,
  seedReviewCard,
  seedReviewExercise,
  seedReviewSense,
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
 * `POST /v1/review/cards/{id}/grade` (T-030b) against a real Postgres.
 *
 * A guest answers the seeded lesson item, which creates its card (due minutes later,
 * in `learning`). The grade service runs on a clock a day ahead, so that card is due
 * when it is graded — the lesson routes keep the real clock.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('grade.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

const DAY = 86_400_000;
let LEARNER = '';
let TOKEN = '';
let ipCounter = 0;
const freshIp = (): string => {
  ipCounter += 1;
  return `10.9.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
};

async function buildApp(db: Database): Promise<NestFastifyApplication> {
  @Module({
    controllers: [AuthController, LearnController, ReviewController],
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
        provide: REVIEW_SERVICE,
        useFactory: (): ReviewService =>
          new ReviewService(
            db,
            systemClock(() => Date.now()),
          ),
      },
      {
        provide: GRADE_SERVICE,
        useFactory: (): GradeService =>
          new GradeService(
            db,
            systemClock(() => Date.now() + DAY),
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

const answer = (optionId: string, over: Record<string, unknown> = {}) => ({
  itemId: SEED_IDS.completableExercise,
  answer: { kind: 'option', optionId },
  elapsedMs: 2400,
  attemptNo: 1,
  usedHint: false,
  usedExplain: false,
  clientTs: new Date(Date.now() + DAY).toISOString(),
  tzOffsetMinutes: 360,
  ...over,
});

describeDb('T-030b · POST /v1/review/cards/:id/grade', () => {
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

  async function startGuest(): Promise<{ userId: string; accessToken: string }> {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: freshIp(),
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    expect(res.statusCode, res.body).toBe(200);
    const body = AuthResponse.parse(res.json());
    return { userId: body.user.id, accessToken: body.tokens.accessToken };
  }

  /** Answers the seeded item in a lesson session, creating the learner's card. */
  async function cardViaLesson(token: string = TOKEN): Promise<string> {
    const created = await app.inject({
      method: 'POST',
      url: '/v1/learn/lesson-sessions',
      headers: headers(randomUUID(), token),
      payload: {
        lessonId: SEED_IDS.completableLesson,
        mode: 'normal',
        clientStartedAt: new Date().toISOString(),
        tzOffsetMinutes: 360,
      },
    });
    const { sessionId } = CreateSessionResponse.parse(created.json());
    const answered = await app.inject({
      method: 'POST',
      url: `/v1/learn/lesson-sessions/${sessionId}/answers`,
      headers: headers(randomUUID(), token),
      payload: answer('a', { clientTs: new Date().toISOString() }),
    });
    expect(answered.statusCode, answered.body).toBe(201);
    const cards = await learnerCards(db, LEARNER);
    const id = cards[0]?.id;
    if (id === undefined) throw new Error('no card');
    return id;
  }

  const grade = (cardId: string, key: string | undefined, payload: object = answer('a')) =>
    app.inject({
      method: 'POST',
      url: `/v1/review/cards/${cardId}/grade`,
      headers: headers(key),
      payload,
    });

  beforeEach(async () => {
    const g = await startGuest();
    LEARNER = g.userId;
    TOKEN = g.accessToken;
  });

  it('grades a correct answer on the server, schedules the card and pays GQ13', async () => {
    const cardId = await cardViaLesson();
    const res = await grade(cardId, randomUUID());
    expect(res.statusCode, res.body).toBe(200);
    const body = GradeCardResponse.parse(res.json());
    expect(body.correct).toBe(true);
    expect(body.expected).toBeUndefined();
    expect(body.xpAwarded).toBe(2);
    // One review GP; the 5-review streak floor and the goal are not reached.
    expect(body.gpAwarded).toBe(1);
    expect(body.card.reps).toBe(2);
    expect(await learnerReviews(db, LEARNER)).toHaveLength(2);
  });

  it('pays no XP for a wrong answer, still counts the review, and reveals the answer', async () => {
    const cardId = await cardViaLesson();
    const body = GradeCardResponse.parse((await grade(cardId, randomUUID(), answer('b'))).json());
    expect(body.correct).toBe(false);
    expect(body.expected).toBe('a');
    expect(body.xpAwarded).toBe(0);
    expect(body.gpAwarded).toBe(1);
    expect(body.card.state).not.toBe('review');
    // `03 RV-2`, I3: a review miss lands in the same Mistake Ledger as a lesson miss.
    const ledger = await learnerMistakes(db, LEARNER);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({
      correctAnswer: 'a',
      consecutiveCorrects: 0,
      resolvedAt: null,
    });
  });

  it('keeps every ledger equal to its rollup (11 §8.2)', async () => {
    const cardId = await cardViaLesson();
    await grade(cardId, randomUUID());
    const t = await learnerRewardTotals(db, LEARNER);
    expect(t.xpEvents).toBe(2);
    expect(t.xpTotal).toBe(t.xpEvents);
    expect(t.xpDaily).toBe(t.xpEvents);
    expect(t.treeGp).toBe(t.gpEvents);
    expect(t.walletPearls).toBe(t.pearlTransactions);
  });

  it('replays a repeated Idempotency-Key without a second review or award', async () => {
    const cardId = await cardViaLesson();
    const key = randomUUID();
    const payload = answer('a');
    const first = await grade(cardId, key, payload);
    const totals = await learnerRewardTotals(db, LEARNER);
    const second = await grade(cardId, key, payload);
    expect(second.json()).toEqual(first.json());
    expect(await learnerRewardTotals(db, LEARNER)).toEqual(totals);
    expect(await learnerReviews(db, LEARNER)).toHaveLength(2);
  });

  it('refuses a card that is not due yet', async () => {
    const cardId = await cardViaLesson();
    const res = await grade(
      cardId,
      randomUUID(),
      answer('a', { clientTs: new Date().toISOString() }),
    );
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'SRS_CARD_NOT_DUE' });
  });

  it("404s another learner's card", async () => {
    const cardId = await cardViaLesson();
    const other = await startGuest();
    const res = await app.inject({
      method: 'POST',
      url: `/v1/review/cards/${cardId}/grade`,
      headers: headers(randomUUID(), other.accessToken),
      payload: answer('a'),
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'SRS_CARD_NOT_FOUND' });
  });

  it('refuses an item that is not an exercise for this card', async () => {
    const cardId = await cardViaLesson();
    const res = await grade(cardId, randomUUID(), answer('a', { itemId: randomUUID() }));
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('refuses an exercise type the server does not grade yet, recording nothing', async () => {
    const cardId = await cardViaLesson();
    const res = await grade(
      cardId,
      randomUUID(),
      answer('a', { itemId: SEED_IDS.unsupportedExercise }),
    );
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: 'EXERCISE_TYPE_UNSUPPORTED' });
    expect(await learnerReviews(db, LEARNER)).toHaveLength(1);
  });

  it('requires an Idempotency-Key', async () => {
    const cardId = await cardViaLesson();
    const res = await grade(cardId, undefined);
    expect(res.statusCode).toBe(400);
  });

  it('reveals expectedPairs on a wrong match_pairs grade and omits them when the pairs are right', async () => {
    const pairs = { l1: 'r1', l2: 'r2', l3: 'r3' };
    const exercisePayload = {
      skillKey: 'vocabulary',
      prompt: { bn: 'জোড়া লাগাও', en: 'Match' },
      left: [
        { id: 'l1', text: 'fish' },
        { id: 'l2', text: 'rice' },
        { id: 'l3', text: 'water' },
      ],
      right: [
        { id: 'r1', textBn: 'মাছ' },
        { id: 'r2', textBn: 'ভাত' },
        { id: 'r3', textBn: 'পানি' },
      ],
    };
    const due = new Date().toISOString();
    const seedDue = async () => {
      const { senseId } = await seedReviewSense(db);
      const exerciseId = randomUUID();
      await seedReviewExercise(db, {
        id: exerciseId,
        type: 'match_pairs',
        senseId,
        payload: exercisePayload,
        answerKey: { exerciseId, type: 'match_pairs', correct: [], alternates: [], pairs },
      });
      const cardId = await seedReviewCard(db, {
        userId: LEARNER,
        wordSenseId: senseId,
        state: 'review',
        dueAt: due,
        reps: 1,
        lastReviewAt: new Date(Date.now() - DAY).toISOString(),
      });
      return { exerciseId, cardId };
    };
    const bodyFor = (exerciseId: string, made: Record<string, string>) => ({
      ...answer('a'),
      itemId: exerciseId,
      answer: { kind: 'pairs', pairs: made },
    });

    const missedCard = await seedDue();
    const wrongBody = bodyFor(missedCard.exerciseId, { l1: 'r2', l2: 'r1', l3: 'r3' });
    const key = randomUUID();
    const wrong = await grade(missedCard.cardId, key, wrongBody);
    expect(wrong.statusCode, wrong.body).toBe(200);
    const missed = GradeCardResponse.parse(wrong.json());
    expect(missed.correct).toBe(false);
    expect(missed.expected).toEqual([]);
    expect(missed.expectedPairs).toEqual(pairs);
    const replay = await grade(missedCard.cardId, key, wrongBody);
    expect(replay.json()).toEqual(wrong.json());

    const hitCard = await seedDue();
    const right = await grade(hitCard.cardId, randomUUID(), bodyFor(hitCard.exerciseId, pairs));
    expect(right.statusCode, right.body).toBe(200);
    const hit = GradeCardResponse.parse(right.json());
    expect(hit.correct).toBe(true);
    expect(hit.expected).toBeUndefined();
    expect(hit.expectedPairs).toBeUndefined();
  });

  describe('AQ30 (P131): a grade lands inside [now − 7 days, now]', () => {
    /** A review card due 20 days ago, last reviewed 30 days ago, with a live MCQ item. */
    async function longDue(): Promise<{ cardId: string; exerciseId: string }> {
      const { senseId } = await seedReviewSense(db);
      const exerciseId = randomUUID();
      await seedReviewExercise(db, {
        id: exerciseId,
        type: 'mcq_text',
        senseId,
        payload: {
          skillKey: 'vocabulary',
          prompt: { bn: 'কোনটি?', en: 'Which one?' },
          options: [
            { id: 'a', text: 'Hilsa' },
            { id: 'b', text: 'Prawn' },
          ],
        },
        answerKey: { exerciseId, type: 'mcq_text', correct: 'a', alternates: [] },
      });
      const cardId = await seedReviewCard(db, {
        userId: LEARNER,
        wordSenseId: senseId,
        state: 'review',
        dueAt: new Date(Date.now() - 20 * DAY).toISOString(),
        lastReviewAt: new Date(Date.now() - 30 * DAY).toISOString(),
        scheduledDays: 10,
        reps: 1,
      });
      return { cardId, exerciseId };
    }

    it('keeps an offline grade from inside the window at the moment it was done', async () => {
      const { cardId, exerciseId } = await longDue();
      const at = new Date(Date.now() - 3 * DAY).toISOString();
      const res = await grade(
        cardId,
        randomUUID(),
        answer('a', { itemId: exerciseId, clientTs: at }),
      );
      expect(res.statusCode, res.body).toBe(200);
      expect(GradeCardResponse.parse(res.json()).card.lastReviewedAt).toBe(at);
    });

    it('clamps a grade from a clock set back past the window to its first instant, and keeps it', async () => {
      const { cardId, exerciseId } = await longDue();
      // The grade service's clock runs a day ahead (see the top of this file).
      const before = Date.now() + DAY;
      const res = await grade(
        cardId,
        randomUUID(),
        answer('a', { itemId: exerciseId, clientTs: new Date(before - 10 * DAY).toISOString() }),
      );
      const after = Date.now() + DAY;
      expect(res.statusCode, res.body).toBe(200);
      const body = GradeCardResponse.parse(res.json());
      // Learning is kept (I4): the review counts and pays, on the oldest allowed instant.
      expect(body.xpAwarded).toBe(2);
      const at = Date.parse(body.card.lastReviewedAt ?? '');
      expect(at).toBeGreaterThanOrEqual(before - MAX_CLIENT_LAG_MS);
      expect(at).toBeLessThanOrEqual(after - MAX_CLIENT_LAG_MS);
    });
  });
});
