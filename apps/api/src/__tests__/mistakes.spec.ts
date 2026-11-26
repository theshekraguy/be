import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { systemClock } from '@boro/learning-engine';
import {
  AuthResponse,
  CreateSessionResponse,
  MistakeAnswerResponse,
  MistakeListResponse,
  MistakeRetryResponse,
  SubmitAnswerResponse,
} from '@boro/schemas';
import {
  SEED_IDS,
  clearExerciseCardTarget,
  createDb,
  ensureHeartsState,
  learnerMistakes,
  learnerReviews,
  learnerRewardTotals,
  seedMvp,
  seedReviewExercise,
  seedTypedLesson,
  writeMistake,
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
import { MistakesController } from '../modules/review/mistakes.controller.js';
import { MistakesService } from '../modules/review/mistakes.service.js';
import { MISTAKES_SERVICE } from '../modules/review/review.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/**
 * Mistake Ledger reads (T-045b) against a real Postgres: the open list, the retry
 * set, and grading a retry through the same card store — with no reward rows.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('mistakes.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

let ipCounter = 0;
const freshIp = (): string => {
  ipCounter += 1;
  return `10.45.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
};

async function buildApp(db: Database): Promise<NestFastifyApplication> {
  @Module({
    controllers: [AuthController, LearnController, MistakesController],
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
        provide: MISTAKES_SERVICE,
        useFactory: (): MistakesService =>
          new MistakesService(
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

describeDb('T-045b · mistake ledger reads', () => {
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

  async function guest(): Promise<{ userId: string; token: string }> {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: freshIp(),
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    expect(res.statusCode, res.body).toBe(200);
    const body = AuthResponse.parse(res.json());
    return { userId: body.user.id, token: body.tokens.accessToken };
  }

  const headers = (token: string, key?: string): Record<string, string> => ({
    'content-type': 'application/json',
    authorization: `Bearer ${token}`,
    ...(key !== undefined ? { 'idempotency-key': key } : {}),
  });

  /** A wrong answer in the seeded lesson, which opens one ledger row. */
  async function missLesson(token: string): Promise<void> {
    const created = await app.inject({
      method: 'POST',
      url: '/v1/learn/lesson-sessions',
      headers: headers(token, randomUUID()),
      payload: {
        lessonId: SEED_IDS.completableLesson,
        mode: 'normal',
        clientStartedAt: new Date().toISOString(),
        tzOffsetMinutes: 360,
      },
    });
    expect(created.statusCode, created.body).toBe(201);
    const { sessionId } = CreateSessionResponse.parse(created.json());
    const answered = await app.inject({
      method: 'POST',
      url: `/v1/learn/lesson-sessions/${sessionId}/answers`,
      headers: headers(token, randomUUID()),
      payload: {
        itemId: SEED_IDS.completableExercise,
        answer: { kind: 'option', optionId: 'b' },
        elapsedMs: 2400,
        attemptNo: 1,
        usedHint: false,
        usedExplain: false,
        clientTs: new Date().toISOString(),
        tzOffsetMinutes: 360,
      },
    });
    expect(answered.statusCode, answered.body).toBe(201);
  }

  const answerBody = (exerciseId: string, optionId: string) => ({
    itemId: exerciseId,
    answer: { kind: 'option', optionId },
    elapsedMs: 1800,
    attemptNo: 1,
    usedHint: false,
    usedExplain: false,
    clientTs: new Date().toISOString(),
    tzOffsetMinutes: 360,
  });

  const postAnswer = (token: string, exerciseId: string, optionId: string, key?: string) =>
    app.inject({
      method: 'POST',
      url: `/v1/review/mistakes/${exerciseId}/answer`,
      headers: headers(token, key ?? randomUUID()),
      payload: answerBody(exerciseId, optionId),
    });

  it('is empty, then lists the lesson miss with display strings, and hides it from anyone else', async () => {
    const learner = await guest();
    const empty = await app.inject({
      method: 'GET',
      url: '/v1/review/mistakes',
      headers: headers(learner.token),
    });
    expect(empty.statusCode, empty.body).toBe(200);
    expect(MistakeListResponse.parse(empty.json())).toEqual({ data: [], nextCursor: null });

    await missLesson(learner.token);
    const listed = await app.inject({
      method: 'GET',
      url: '/v1/review/mistakes',
      headers: headers(learner.token),
    });
    expect(listed.statusCode, listed.body).toBe(200);
    const page = MistakeListResponse.parse(listed.json());
    expect(page.nextCursor).toBeNull();
    expect(page.data).toHaveLength(1);
    expect(page.data[0]).toMatchObject({
      exerciseId: SEED_IDS.completableExercise,
      skillKey: 'vocabulary',
      errorPatternId: null,
      patternLabel: null,
      prompt: {
        bn: 'ইলিশ মাছের ইংরেজি কোনটি?',
        en: 'Which English word means ইলিশ?',
      },
      givenAnswer: 'Prawn',
      expectedAnswer: 'Hilsa',
      consecutiveCorrects: 0,
      resolvedAt: null,
    });

    const other = await guest();
    const hidden = await app.inject({
      method: 'GET',
      url: '/v1/review/mistakes',
      headers: headers(other.token),
    });
    expect(MistakeListResponse.parse(hidden.json()).data).toEqual([]);
  });

  it('pages 2, 2, 1 with no repeats, and 422s a cursor it did not issue', async () => {
    const learner = await guest();
    const ids: string[] = [];
    for (let day = 1; day <= 5; day += 1) {
      const id = await seedReviewExercise(db, {
        type: 'mcq_text',
        payload: { skillKey: 'grammar' },
      });
      ids.push(id);
      await db.transaction((tx) =>
        writeMistake(tx as unknown as Database, learner.userId, {
          exerciseId: id,
          skillId: null,
          wordId: null,
          givenAnswer: { kind: 'option', optionId: 'x' },
          correctAnswer: 'a',
          localDate: `2026-11-0${day}`,
          at: `2026-11-0${day}T00:00:00.000Z`,
          decide: () => ({ kind: 'record' }),
        }),
      );
    }

    const seen: string[] = [];
    const sizes: number[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const url = `/v1/review/mistakes?limit=2${cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`}`;
      const res = await app.inject({ method: 'GET', url, headers: headers(learner.token) });
      expect(res.statusCode, res.body).toBe(200);
      const page = MistakeListResponse.parse(res.json());
      sizes.push(page.data.length);
      seen.push(...page.data.map((row) => row.exerciseId));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor !== null && pages < 10);

    expect(pages).toBe(3);
    expect(sizes).toEqual([2, 2, 1]);
    expect(seen).toEqual([...ids].reverse());
    expect(new Set(seen).size).toBe(5);

    const foreign = Buffer.from(
      JSON.stringify({ maturedAt: '2026-11-01T00:00:00.000Z', wordId: randomUUID() }),
      'utf8',
    ).toString('base64url');
    const bad = await app.inject({
      method: 'GET',
      url: `/v1/review/mistakes?cursor=${foreign}`,
      headers: headers(learner.token),
    });
    expect(bad.statusCode).toBe(422);
    expect(bad.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
    const garbage = await app.inject({
      method: 'GET',
      url: '/v1/review/mistakes?cursor=not-a-cursor',
      headers: headers(learner.token),
    });
    expect(garbage.statusCode).toBe(422);
  });

  it('serves the missed exercise in the retry set, with no answer key', async () => {
    const learner = await guest();
    await missLesson(learner.token);
    await db.transaction((tx) =>
      writeMistake(tx as unknown as Database, learner.userId, {
        exerciseId: SEED_IDS.unsupportedExercise,
        skillId: null,
        wordId: null,
        givenAnswer: { kind: 'text', text: 'nope' },
        correctAnswer: 'hilsa',
        localDate: '2026-11-01',
        at: '2026-11-01T00:00:00.000Z',
        decide: () => ({ kind: 'record' }),
      }),
    );

    const res = await app.inject({
      method: 'GET',
      url: '/v1/review/mistakes/retry',
      headers: headers(learner.token),
    });
    expect(res.statusCode, res.body).toBe(200);
    const body = MistakeRetryResponse.parse(res.json());
    expect(body.items.map((item) => item.itemId)).toEqual([SEED_IDS.completableExercise]);
    const item = body.items[0];
    if (item === undefined) throw new Error('retry set was empty');
    expect(item.source).toBe('mistake_ledger');
    expect(item.position).toBe(0);
    expect(item.srsCardId).toEqual(expect.any(String));
    expect(item.exercise).not.toHaveProperty('answerKey');
    expect(item.exercise).not.toHaveProperty('correct');
    expect(item.exercise).not.toHaveProperty('alternates');
    expect(JSON.stringify(body)).not.toContain('answerKey');
  });

  it('keeps a wrong retry open, writes one review, and awards nothing', async () => {
    const learner = await guest();
    await missLesson(learner.token);
    const before = await learnerRewardTotals(db, learner.userId);
    const heartsBefore = await ensureHeartsState(db, learner.userId, new Date().toISOString());

    const res = await postAnswer(learner.token, SEED_IDS.completableExercise, 'c');
    expect(res.statusCode, res.body).toBe(200);
    const body = MistakeAnswerResponse.parse(res.json());
    expect(body.correct).toBe(false);
    expect(body.expected).toBe('a');
    expect(body.resolved).toBe(false);
    expect(body.consecutiveCorrects).toBe(0);

    const [row] = await learnerMistakes(db, learner.userId);
    expect(row).toMatchObject({
      exerciseId: SEED_IDS.completableExercise,
      occurrences: 2,
      consecutiveCorrects: 0,
      resolvedAt: null,
    });
    expect(await learnerRewardTotals(db, learner.userId)).toEqual(before);
    expect(await ensureHeartsState(db, learner.userId, new Date().toISOString())).toEqual(
      heartsBefore,
    );
    const retries = (await learnerReviews(db, learner.userId)).filter((r) => r.sessionId === null);
    expect(retries).toHaveLength(1);
  });

  it('does not resolve a correct retry on the same local day (P58)', async () => {
    const learner = await guest();
    await missLesson(learner.token);
    const res = await postAnswer(learner.token, SEED_IDS.completableExercise, 'a');
    expect(res.statusCode, res.body).toBe(200);
    const body = MistakeAnswerResponse.parse(res.json());
    expect(body.correct).toBe(true);
    expect(body.expected).toBeUndefined();
    expect(body.resolved).toBe(false);
    expect(body.consecutiveCorrects).toBe(0);
    const [row] = await learnerMistakes(db, learner.userId);
    expect(row).toMatchObject({ occurrences: 1, consecutiveCorrects: 0, resolvedAt: null });
  });

  it('replays an idempotency key as the same response and one review', async () => {
    const learner = await guest();
    await missLesson(learner.token);
    const key = randomUUID();
    // One body: a second `clientTs` would be a different request, not a replay.
    const payload = answerBody(SEED_IDS.completableExercise, 'c');
    const send = () =>
      app.inject({
        method: 'POST',
        url: `/v1/review/mistakes/${SEED_IDS.completableExercise}/answer`,
        headers: headers(learner.token, key),
        payload,
      });
    const first = await send();
    const second = await send();
    expect(first.statusCode, first.body).toBe(200);
    expect(second.statusCode, second.body).toBe(200);
    expect(second.json()).toEqual(first.json());
    const retries = (await learnerReviews(db, learner.userId)).filter((r) => r.sessionId === null);
    expect(retries).toHaveLength(1);
    const [row] = await learnerMistakes(db, learner.userId);
    expect(row?.occurrences).toBe(2);
  });

  it('422s a mismatched itemId and does not write a review', async () => {
    const learner = await guest();
    await missLesson(learner.token);
    const res = await app.inject({
      method: 'POST',
      url: `/v1/review/mistakes/${SEED_IDS.completableExercise}/answer`,
      headers: headers(learner.token, randomUUID()),
      payload: answerBody('not-the-path-id', 'a'),
    });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
    const retries = (await learnerReviews(db, learner.userId)).filter((r) => r.sessionId === null);
    expect(retries).toHaveLength(0);
  });

  it('404s when the learner has no open row', async () => {
    const learner = await guest();
    const exerciseId = randomUUID();
    const res = await postAnswer(learner.token, exerciseId, 'a');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'MISTAKE_NOT_FOUND' });
    expect(await learnerReviews(db, learner.userId)).toHaveLength(0);
  });

  it('refuses EXERCISE_TARGET_MISSING before any write (EXT-1 / DBQ11)', async () => {
    const learner = await guest();
    const exerciseId = await seedReviewExercise(db, { type: 'mcq_text', status: 'live' });
    await clearExerciseCardTarget(db, exerciseId);
    await db.transaction((tx) =>
      writeMistake(tx as unknown as Database, learner.userId, {
        exerciseId,
        skillId: null,
        wordId: null,
        givenAnswer: { kind: 'option', optionId: 'b' },
        correctAnswer: 'a',
        localDate: '2026-11-04',
        at: '2026-11-04T00:00:00.000Z',
        decide: () => ({ kind: 'record' }),
      }),
    );
    const res = await postAnswer(learner.token, exerciseId, 'a');
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: 'EXERCISE_TARGET_MISSING' });
    expect(await learnerReviews(db, learner.userId)).toHaveLength(0);
  });

  it('refuses a retry of a type it cannot grade, and of an exercise that is not live', async () => {
    const learner = await guest();
    await db.transaction((tx) =>
      writeMistake(tx as unknown as Database, learner.userId, {
        exerciseId: SEED_IDS.unsupportedExercise,
        skillId: null,
        wordId: null,
        givenAnswer: { kind: 'text', text: 'nope' },
        correctAnswer: 'hilsa',
        localDate: '2026-11-02',
        at: '2026-11-02T00:00:00.000Z',
        decide: () => ({ kind: 'record' }),
      }),
    );
    const ungraded = await app.inject({
      method: 'POST',
      url: `/v1/review/mistakes/${SEED_IDS.unsupportedExercise}/answer`,
      headers: headers(learner.token, randomUUID()),
      payload: {
        ...answerBody(SEED_IDS.unsupportedExercise, 'a'),
        answer: { kind: 'text', text: 'hilsa' },
      },
    });
    expect(ungraded.statusCode).toBe(422);
    expect(ungraded.json()).toMatchObject({ code: 'EXERCISE_TYPE_UNSUPPORTED' });

    const draftId = await seedReviewExercise(db, { type: 'mcq_text', status: 'draft' });
    await db.transaction((tx) =>
      writeMistake(tx as unknown as Database, learner.userId, {
        exerciseId: draftId,
        skillId: null,
        wordId: null,
        givenAnswer: { kind: 'option', optionId: 'b' },
        correctAnswer: 'a',
        localDate: '2026-11-03',
        at: '2026-11-03T00:00:00.000Z',
        decide: () => ({ kind: 'record' }),
      }),
    );
    const draft = await postAnswer(learner.token, draftId, 'a');
    expect(draft.statusCode).toBe(422);
    expect(draft.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(await learnerReviews(db, learner.userId)).toHaveLength(0);
  });

  it('shows a new match_pairs miss as its correct pairs, and a stored [] as a blank line', async () => {
    const learner = await guest();
    const { lessonId, ids } = await seedTypedLesson(db, { unitId: SEED_IDS.unit });
    const created = await app.inject({
      method: 'POST',
      url: '/v1/learn/lesson-sessions',
      headers: headers(learner.token, randomUUID()),
      payload: {
        lessonId,
        mode: 'normal',
        clientStartedAt: new Date().toISOString(),
        tzOffsetMinutes: 360,
      },
    });
    expect(created.statusCode, created.body).toBe(201);
    const { sessionId } = CreateSessionResponse.parse(created.json());
    const itemId = ids['match_pairs'];
    if (itemId === undefined) throw new Error('no match_pairs item');
    const answered = await app.inject({
      method: 'POST',
      url: `/v1/learn/lesson-sessions/${sessionId}/answers`,
      headers: headers(learner.token, randomUUID()),
      payload: {
        itemId,
        answer: { kind: 'pairs', pairs: { l1: 'r2', l2: 'r1', l3: 'r3' } },
        elapsedMs: 2400,
        attemptNo: 1,
        usedHint: false,
        usedExplain: false,
        clientTs: new Date().toISOString(),
        tzOffsetMinutes: 360,
      },
    });
    expect(answered.statusCode, answered.body).toBe(201);
    const graded = SubmitAnswerResponse.parse(answered.json());
    expect(graded.correct).toBe(false);
    expect(graded.expectedPairs).toEqual({ l1: 'r1', l2: 'r2', l3: 'r3' });

    const listed = await app.inject({
      method: 'GET',
      url: '/v1/review/mistakes',
      headers: headers(learner.token),
    });
    expect(listed.statusCode, listed.body).toBe(200);
    const page = MistakeListResponse.parse(listed.json());
    const row = page.data.find((item) => item.exerciseId === itemId);
    const dash = '\u2013';
    expect(row).toMatchObject({
      givenAnswer: `fish ${dash} ভাত, rice ${dash} মাছ, water ${dash} পানি`,
      expectedAnswer: `fish ${dash} মাছ, rice ${dash} ভাত, water ${dash} পানি`,
    });

    const retry = await app.inject({
      method: 'POST',
      url: `/v1/review/mistakes/${itemId}/answer`,
      headers: headers(learner.token, randomUUID()),
      payload: {
        itemId,
        answer: { kind: 'pairs', pairs: { l1: 'r2', l2: 'r1', l3: 'r3' } },
        elapsedMs: 1800,
        attemptNo: 1,
        usedHint: false,
        usedExplain: false,
        clientTs: new Date().toISOString(),
        tzOffsetMinutes: 360,
      },
    });
    expect(retry.statusCode, retry.body).toBe(200);
    const retryBody = MistakeAnswerResponse.parse(retry.json());
    expect(retryBody.correct).toBe(false);
    expect(retryBody.expectedPairs).toEqual({ l1: 'r1', l2: 'r2', l3: 'r3' });

    const oldId = await seedReviewExercise(db, {
      type: 'match_pairs',
      payload: {
        skillKey: 'vocabulary',
        left: [{ id: 'l1', text: 'fish' }],
        right: [{ id: 'r1', textBn: 'মাছ' }],
      },
    });
    await db.transaction((tx) =>
      writeMistake(tx as unknown as Database, learner.userId, {
        exerciseId: oldId,
        skillId: null,
        wordId: null,
        givenAnswer: { kind: 'pairs', pairs: { l1: 'r1' } },
        correctAnswer: [],
        localDate: '2026-11-01',
        at: '2026-11-01T00:00:00.000Z',
        decide: () => ({ kind: 'record' }),
      }),
    );
    const withOld = await app.inject({
      method: 'GET',
      url: '/v1/review/mistakes',
      headers: headers(learner.token),
    });
    const old = MistakeListResponse.parse(withOld.json()).data.find(
      (item) => item.exerciseId === oldId,
    );
    expect(old).toMatchObject({
      givenAnswer: `fish ${dash} মাছ`,
      expectedAnswer: '',
    });
  });

  it('requires an idempotency key and a token', async () => {
    const learner = await guest();
    const noKey = await app.inject({
      method: 'POST',
      url: `/v1/review/mistakes/${SEED_IDS.completableExercise}/answer`,
      headers: headers(learner.token),
      payload: answerBody(SEED_IDS.completableExercise, 'a'),
    });
    expect(noKey.statusCode).toBe(400);
    expect(noKey.json()).toMatchObject({ code: 'IDEMPOTENCY_KEY_REQUIRED' });

    expect((await app.inject({ method: 'GET', url: '/v1/review/mistakes' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/v1/review/mistakes/retry' })).statusCode).toBe(
      401,
    );
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/review/mistakes/${SEED_IDS.completableExercise}/answer`,
          payload: answerBody(SEED_IDS.completableExercise, 'a'),
        })
      ).statusCode,
    ).toBe(401);
  });
});
