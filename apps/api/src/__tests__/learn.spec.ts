import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { MAX_CLIENT_LAG_MS, localDate, systemClock, C } from '@boro/learning-engine';
import {
  AuthResponse,
  CompleteSessionResponse,
  ExportBundle,
  CreateSessionResponse,
  SubmitAnswerResponse,
} from '@boro/schemas';
import {
  SEED_IDS,
  cardTargets,
  clearExerciseCardTarget,
  createDb,
  createLessonSession,
  findOpenSession,
  learnerCards,
  learnerMistakes,
  learnerRewardTotals,
  learnerReviews,
  saveHeartsState,
  seedLiveLesson,
  seedTypedLesson,
  seedMvp,
  seedReviewCard,
  seedReviewExercise,
  seedReviewSense,
  seedStreak,
  setAccountCreatedAt,
  type Database,
} from '@boro/db';
import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { IdempotencyInterceptor } from '../common/interceptors/idempotency.interceptor.js';
import { MemoryIdempotencyStore } from '../common/interceptors/memory-idempotency.store.js';
import { LearnController } from '../modules/learn/learn.controller.js';
import { LearnService } from '../modules/learn/learn.service.js';
import { LEARN_SERVICE } from '../modules/learn/learn.tokens.js';
import { AuthController, MeController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/**
 * Integration tests for the T-008 endpoints, against a REAL Postgres.
 *
 * `11 §6.2` specifies Testcontainers; `20 §5` drops Redis, so it is Postgres only.
 * This suite talks to whatever `DATABASE_URL` points at and **skips loudly** when it
 * is unset, rather than mocking the database — the things worth testing here are the
 * ones a mock cannot show: that `srs_card_target_exactly_one` is satisfied, that the
 * append-only trigger permits the insert, and that a replayed answer appends exactly
 * one review.
 */
const DATABASE_URL = process.env['DATABASE_URL'];

/**
 * Each test gets its OWN learner rather than a shared one wiped between cases.
 * `srs_reviews` and `xp_events` are append-only and the trigger rejects a DELETE —
 * including a cascade from `users` — so "clean up afterwards" is not available here
 * (and that is DBQ5: account deletion does not currently work at all).
 *
 * The learner is a GUEST started through `POST /v1/auth/guest`, exactly as the app
 * does on first launch (T-020), and every learn call carries its access token.
 */
let LEARNER = '';
let TOKEN = '';

let ipCounter = 0;
/** The guest route is rate-limited per IP; each start gets its own address. */
const freshIp = (): string => {
  ipCounter += 1;
  return `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
};

const describeDb = DATABASE_URL === undefined ? describe.skip : describe;

if (DATABASE_URL === undefined) {
  // Visible in the CI log rather than a silently green run.
  console.warn('learn.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

async function buildApp(db: Database): Promise<NestFastifyApplication> {
  @Module({
    controllers: [AuthController, MeController, LearnController],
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
      // Constructed explicitly: its constructor args are all optional, and Nest
      // cannot infer them without emitted decorator metadata (see health.tokens.ts).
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

const answerBody = (optionId: string, elapsedMs = 2400): Record<string, unknown> => ({
  itemId: SEED_IDS.exercise,
  answer: { kind: 'option', optionId },
  elapsedMs,
  attemptNo: 1,
  usedHint: false,
  usedExplain: false,
  clientTs: new Date().toISOString(),
  tzOffsetMinutes: 360,
});

describeDb('T-008 · one exercise end to end', () => {
  let db: Database;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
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
    expect(body.user.isGuest).toBe(true);
    return { userId: body.user.id, accessToken: body.tokens.accessToken };
  }

  beforeEach(async () => {
    const guest = await startGuest();
    LEARNER = guest.userId;
    TOKEN = guest.accessToken;
  });

  async function createSession(): Promise<CreateSessionResponse> {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/learn/lesson-sessions',
      headers: headers(randomUUID()),
      payload: {
        lessonId: SEED_IDS.lesson,
        mode: 'normal',
        clientStartedAt: new Date().toISOString(),
        tzOffsetMinutes: 360,
      },
    });
    expect(res.statusCode, res.body).toBe(201);
    return CreateSessionResponse.parse(res.json());
  }

  describe('POST /v1/learn/lesson-sessions', () => {
    const start = (target: NestFastifyApplication, key: string | undefined) =>
      target.inject({
        method: 'POST',
        url: '/v1/learn/lesson-sessions',
        headers: headers(key),
        payload: {
          lessonId: SEED_IDS.lesson,
          mode: 'normal',
          clientStartedAt: '2026-11-18T05:00:00.000Z',
          tzOffsetMinutes: 360,
        },
      });

    it('returns the same session for a retried Idempotency-Key (T-026)', async () => {
      const key = randomUUID();
      const first = CreateSessionResponse.parse((await start(app, key)).json());
      const again = CreateSessionResponse.parse((await start(app, key)).json());
      expect(again.sessionId).toBe(first.sessionId);
    });

    it('returns that session even after a restart lost the replay cache', async () => {
      // A second app instance has an empty in-memory store, like a restarted server:
      // only the stored key on `lesson_sessions` can find the session now.
      const key = randomUUID();
      const first = CreateSessionResponse.parse((await start(app, key)).json());
      const restarted = await buildApp(db);
      try {
        const res = await start(restarted, key);
        expect(res.statusCode, res.body).toBe(201);
        const replay = CreateSessionResponse.parse(res.json());
        expect(replay.sessionId).toBe(first.sessionId);
        expect(replay.items.map((i) => i.itemId)).toEqual(first.items.map((i) => i.itemId));
      } finally {
        await restarted.close();
      }
    });

    it('requires an Idempotency-Key', async () => {
      const res = await start(app, undefined);
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: 'IDEMPOTENCY_KEY_REQUIRED' });
    });

    it('returns the lesson queue in teaching order', async () => {
      const session = await createSession();
      expect(session.items).toHaveLength(2);
      expect(session.items[0]?.exercise.type).toBe('mcq_text');
      expect(session.items.map((i) => i.position)).toEqual([0, 1]);
    });

    it("carries an item's calibration through to the client", async () => {
      // `07 §4.1`: the selector needs b* and a. They are optional on the DTO because
      // an uncalibrated item has neither (`20 §6.2`), so both paths must work.
      const session = await createSession();
      expect(session.items[0]?.exercise.irtDifficulty).toBeCloseTo(-1.2, 5);
      expect(session.items[0]?.exercise.medianElapsedMs).toBe(4200);
      expect(session.items[1]?.exercise.irtDifficulty).toBeUndefined();
    });

    it('never ships the answer key to the client', async () => {
      // The whole point of keeping it in a separate column (`content/exercise.ts`).
      const res = await app.inject({
        method: 'POST',
        url: '/v1/learn/lesson-sessions',
        headers: headers(randomUUID()),
        payload: {
          lessonId: SEED_IDS.lesson,
          mode: 'normal',
          clientStartedAt: new Date().toISOString(),
          tzOffsetMinutes: 360,
        },
      });
      expect(res.body).not.toContain('answerKey');
      expect(res.body).not.toContain('answer_key');
      expect(res.body).not.toContain('"correct"');
    });

    it('keeps hearts off for a new account (02 §5.4)', async () => {
      const session = await createSession();
      expect(session.hearts.enabled).toBe(false);
      expect(session.hearts.hearts).toBeNull();
    });

    it('404s an unknown lesson without saying whether it exists', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/learn/lesson-sessions',
        headers: headers(randomUUID()),
        payload: {
          lessonId: '01932000-0000-7000-8000-0000000000ff',
          mode: 'normal',
          clientStartedAt: new Date().toISOString(),
          tzOffsetMinutes: 360,
        },
      });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ code: 'LESSON_NOT_FOUND' });
    });

    it('401s without an access token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/learn/lesson-sessions',
        headers: { 'content-type': 'application/json' },
        payload: {
          lessonId: SEED_IDS.lesson,
          mode: 'normal',
          clientStartedAt: new Date().toISOString(),
          tzOffsetMinutes: 360,
        },
      });
      expect(res.statusCode).toBe(401);
    });

    it('422s a malformed body with the field path', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/learn/lesson-sessions',
        headers: headers(randomUUID()),
        payload: { lessonId: 'not-a-uuid', clientStartedAt: 'yesterday', tzOffsetMinutes: 360 },
      });
      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
    });
  });

  describe('POST /v1/learn/lesson-sessions/:id/answers', () => {
    it('grades a correct answer and schedules the card', async () => {
      const session = await createSession();
      const res = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/answers`,
        headers: headers('11111111-1111-4111-8111-111111111111'),
        payload: answerBody('a'),
      });
      expect(res.statusCode, res.body).toBe(201);
      const body = SubmitAnswerResponse.parse(res.json());
      expect(body.correct).toBe(true);
      expect(body.matchKind).toBe('exact');
      // Not revealed while the learner could still earn it.
      expect(body.expected).toBeUndefined();
      expect(body.srsUpdate?.state).not.toBe('new');
    });

    it('reveals the expected answer only when the learner got it wrong', async () => {
      const session = await createSession();
      const res = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/answers`,
        headers: headers('22222222-2222-4222-8222-222222222222'),
        payload: answerBody('b'),
      });
      const body = SubmitAnswerResponse.parse(res.json());
      expect(body.correct).toBe(false);
      expect(body.expected).toBe('a');
    });

    it('reveals expectedPairs only for a wrong match_pairs answer, and replays that body', async () => {
      const { lessonId, ids } = await seedTypedLesson(db, { unitId: SEED_IDS.unit });
      const created = await app.inject({
        method: 'POST',
        url: '/v1/learn/lesson-sessions',
        headers: headers(randomUUID()),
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
      const pairs = { l1: 'r1', l2: 'r2', l3: 'r3' };
      const wrong = {
        ...answerBody('a'),
        itemId,
        answer: { kind: 'pairs', pairs: { l1: 'r2', l2: 'r1', l3: 'r3' } },
      };
      const url = `/v1/learn/lesson-sessions/${sessionId}/answers`;
      const key = randomUUID();
      const first = await app.inject({
        method: 'POST',
        url,
        headers: headers(key),
        payload: wrong,
      });
      expect(first.statusCode, first.body).toBe(201);
      const body = SubmitAnswerResponse.parse(first.json());
      expect(body.correct).toBe(false);
      expect(body.expected).toEqual([]);
      expect(body.expectedPairs).toEqual(pairs);
      const replay = await app.inject({
        method: 'POST',
        url,
        headers: headers(key),
        payload: wrong,
      });
      expect(replay.statusCode).toBe(201);
      expect(replay.json()).toEqual(first.json());

      const right = await app.inject({
        method: 'POST',
        url,
        headers: headers(randomUUID()),
        payload: { ...wrong, answer: { kind: 'pairs', pairs } },
      });
      expect(right.statusCode, right.body).toBe(201);
      const ok = SubmitAnswerResponse.parse(right.json());
      expect(ok.correct).toBe(true);
      expect(ok.expected).toBeUndefined();
      expect(ok.expectedPairs).toBeUndefined();

      const rows = await learnerMistakes(db, LEARNER);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.correctAnswer).toEqual({ kind: 'pairs', pairs });
    });

    it('collects a miss in the Mistake Ledger once, even when the answer is replayed (RV-2)', async () => {
      const session = await createSession();
      const url = `/v1/learn/lesson-sessions/${session.sessionId}/answers`;
      const key = '2a2a2a2a-2a2a-4a2a-8a2a-2a2a2a2a2a2a';
      const payload = answerBody('b');
      await app.inject({ method: 'POST', url, headers: headers(key), payload });
      await app.inject({ method: 'POST', url, headers: headers(key), payload });

      const rows = await learnerMistakes(db, LEARNER);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        exerciseId: SEED_IDS.exercise,
        givenAnswer: { kind: 'option', optionId: 'b' },
        correctAnswer: 'a',
        occurrences: 1,
        consecutiveCorrects: 0,
        resolvedAt: null,
      });
      expect(rows[0]?.lastEventOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('does not count the same-day re-ask toward leaving the ledger (P58)', async () => {
      const session = await createSession();
      const url = `/v1/learn/lesson-sessions/${session.sessionId}/answers`;
      await app.inject({
        method: 'POST',
        url,
        headers: headers('2b2b2b2b-2b2b-4b2b-8b2b-2b2b2b2b2b2b'),
        payload: answerBody('b'),
      });
      await app.inject({
        method: 'POST',
        url,
        headers: headers('2c2c2c2c-2c2c-4c2c-8c2c-2c2c2c2c2c2c'),
        payload: { ...answerBody('a'), attemptNo: 2 },
      });

      const rows = await learnerMistakes(db, LEARNER);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ consecutiveCorrects: 0, resolvedAt: null });
    });

    it('writes nothing to the ledger for a correct first answer', async () => {
      const session = await createSession();
      await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/answers`,
        headers: headers('2d2d2d2d-2d2d-4d2d-8d2d-2d2d2d2d2d2d'),
        payload: answerBody('a'),
      });
      expect(await learnerMistakes(db, LEARNER)).toEqual([]);
    });

    it('appends the review and derives the card, in that order (CLAUDE.md §5)', async () => {
      const session = await createSession();
      await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/answers`,
        headers: headers('33333333-3333-4333-8333-333333333333'),
        payload: answerBody('a'),
      });

      const reviews = await learnerReviews(db, LEARNER);
      const cards = await learnerCards(db, LEARNER);
      const targets = await cardTargets(db, LEARNER);

      expect(reviews).toHaveLength(1);
      expect(cards).toHaveLength(1);
      expect(reviews[0]?.cardId).toBe(cards[0]?.id);
      // I3: the card points at the word sense, so every surface shares one store.
      expect(targets[0]?.wordSenseId).toBe(SEED_IDS.sense);
      expect(reviews[0]?.stateBefore).toBe('new');
      expect(cards[0]?.state).not.toBe('new');
    });

    it('replays a repeated Idempotency-Key without a second review', async () => {
      // The defect this prevents: an offline queue flushing twice double-schedules
      // the card and, once T-026 lands, double-awards XP (`05 §4.3`).
      const session = await createSession();
      const url = `/v1/learn/lesson-sessions/${session.sessionId}/answers`;
      const key = '44444444-4444-4444-8444-444444444444';

      // The SAME body both times. A replay is a retry of one request, and the
      // interceptor fingerprints the body on purpose — reusing a key with different
      // content is a different bug and gets rejected, which the next test covers.
      const payload = answerBody('a');
      const first = await app.inject({ method: 'POST', url, headers: headers(key), payload });
      const second = await app.inject({ method: 'POST', url, headers: headers(key), payload });

      expect(second.statusCode).toBe(first.statusCode);
      expect(second.json()).toEqual(first.json());

      expect(await learnerReviews(db, LEARNER)).toHaveLength(1);
    });

    it('rejects the same key with a different body', async () => {
      // Two different answers under one key is not a retry — it is a client bug or
      // an attempt to re-grade, and replaying the first response would hide it.
      const session = await createSession();
      const url = `/v1/learn/lesson-sessions/${session.sessionId}/answers`;
      const key = '88888888-8888-4888-8888-888888888888';
      const first = await app.inject({
        method: 'POST',
        url,
        headers: headers(key),
        payload: answerBody('a'),
      });
      expect(first.statusCode).toBe(201);
      const second = await app.inject({
        method: 'POST',
        url,
        headers: headers(key),
        payload: answerBody('b'),
      });
      expect(second.statusCode).toBe(422);
      expect(await learnerReviews(db, LEARNER)).toHaveLength(1);
    });

    it('requires an Idempotency-Key at all', async () => {
      const session = await createSession();
      const res = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/answers`,
        headers: headers(),
        payload: answerBody('a'),
      });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: 'IDEMPOTENCY_KEY_REQUIRED' });
    });

    it("404s another learner's session rather than 403ing it", async () => {
      // A 403 would confirm the session id exists. A 404 says nothing.
      const session = await createSession();
      const res = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/answers`,
        headers: headers('55555555-5555-4555-8555-555555555555', (await startGuest()).accessToken),
        payload: answerBody('a'),
      });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ code: 'SESSION_NOT_FOUND' });
    });

    it('refuses an exercise type T-008 does not grade, rather than half-grading it', async () => {
      // T-027/T-028 add the other components. Until then an honest 422 beats a
      // wrong answer silently recorded against the learner's card.
      const session = await createSession();
      const res = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/answers`,
        headers: headers('99999999-9999-4999-8999-999999999999'),
        payload: { ...answerBody('a'), itemId: SEED_IDS.unsupportedExercise },
      });
      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ code: 'EXERCISE_TYPE_UNSUPPORTED' });
      expect(await learnerReviews(db, LEARNER)).toHaveLength(0);
    });

    it('grades a non-option answer shape as wrong rather than crashing', async () => {
      // An old client, or a client bug, can send `text` for an mcq. It is not a
      // match, and it must not be a 500.
      const session = await createSession();
      const res = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/answers`,
        headers: headers('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
        payload: { ...answerBody('a'), answer: { kind: 'text', text: 'Hilsa' } },
      });
      expect(res.statusCode).toBe(201);
      expect(res.json()).toMatchObject({ correct: false });
    });

    it('reloads an existing card instead of starting it over', async () => {
      // The second answer must schedule FROM the stored card, not from a new one —
      // otherwise every answer looks like a first sight and the interval never grows.
      const session = await createSession();
      const url = `/v1/learn/lesson-sessions/${session.sessionId}/answers`;
      await app.inject({
        method: 'POST',
        url,
        headers: headers('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
        payload: answerBody('a'),
      });
      const second = await app.inject({
        method: 'POST',
        url,
        headers: headers('cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
        payload: answerBody('a'),
      });

      expect(second.statusCode).toBe(201);
      const cards = await learnerCards(db, LEARNER);
      expect(cards).toHaveLength(1);
      expect(cards[0]?.reps).toBe(2);
      expect(await learnerReviews(db, LEARNER)).toHaveLength(2);
    });

    it('graduates a card out of learning across two answers (DBQ4)', async () => {
      // `learning_steps` must survive the round trip through `srs_cards`. Reloaded at
      // step 0 every time, a card stays in `learning` on a 20-minute interval forever,
      // never matures, and the Forest never fills (`0004_srs_learning_steps.sql`).
      const session = await createSession();
      const url = `/v1/learn/lesson-sessions/${session.sessionId}/answers`;
      const first = await app.inject({
        method: 'POST',
        url,
        headers: headers('12121212-1212-4121-8121-121212121212'),
        payload: answerBody('a'),
      });
      expect(SubmitAnswerResponse.parse(first.json()).srsUpdate?.state).toBe('learning');
      expect((await learnerCards(db, LEARNER))[0]?.learningSteps).toBeGreaterThan(0);

      const second = await app.inject({
        method: 'POST',
        url,
        headers: headers('13131313-1313-4131-8131-131313131313'),
        payload: answerBody('a'),
      });
      expect(SubmitAnswerResponse.parse(second.json()).srsUpdate?.state).toBe('review');
      expect((await learnerCards(db, LEARNER))[0]?.state).toBe('review');
    });

    it('401s an access token that does not verify', async () => {
      const session = await createSession();
      const res = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/answers`,
        headers: headers('dddddddd-dddd-4ddd-8ddd-dddddddddddd', `${TOKEN}x`),
        payload: answerBody('a'),
      });
      expect(res.statusCode).toBe(401);
    });

    it('rejects an item that is not in this session', async () => {
      const session = await createSession();
      const res = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/answers`,
        headers: headers('66666666-6666-4666-8666-666666666666'),
        payload: { ...answerBody('a'), itemId: '01932000-0000-7000-8000-0000000000aa' },
      });
      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ code: 'SESSION_ITEM_NOT_IN_QUEUE' });
    });

    it('rates a slow correct answer HARD, not GOOD (07 §2.2)', async () => {
      // `thresholds()` derives from this item's own median, so "slow" is relative to
      // the item rather than to a global constant.
      const session = await createSession();
      await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/answers`,
        headers: headers('77777777-7777-4777-8777-777777777777'),
        payload: answerBody('a', 120_000),
      });
      const reviews = await learnerReviews(db, LEARNER);
      expect(reviews[0]?.rating).toBe(2);
    });
  });
  describe('POST /v1/learn/lesson-sessions/:id/complete (T-026)', () => {
    /** A session on the one-item lesson, answered correctly, ready to complete. */
    async function answeredSession(token: string = TOKEN): Promise<string> {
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
      expect(created.statusCode, created.body).toBe(201);
      const { sessionId } = CreateSessionResponse.parse(created.json());
      const answered = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${sessionId}/answers`,
        headers: headers(randomUUID(), token),
        payload: { ...answerBody('a'), itemId: SEED_IDS.completableExercise },
      });
      expect(answered.statusCode, answered.body).toBe(201);
      return sessionId;
    }

    const completeBody = () => ({
      clientCompletedAt: new Date().toISOString(),
      tzOffsetMinutes: 360,
      answers: [
        {
          itemId: SEED_IDS.completableExercise,
          correct: true,
          attempts: 1,
          elapsedMs: 2400,
          skillKey: 'vocabulary',
        },
      ],
    });

    const complete = (sessionId: string, key: string | undefined, payload = completeBody()) =>
      app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${sessionId}/complete`,
        headers: headers(key),
        payload,
      });

    it('awards what 07 §9 and §13 say a first perfect lesson earns', async () => {
      const res = await complete(await answeredSession(), randomUUID());
      expect(res.statusCode, res.body).toBe(200);
      const body = CompleteSessionResponse.parse(res.json());
      // An ordinary lesson is not a checkpoint (GQ25).
      expect(body.checkpoint).toBeNull();

      // 1 correct × 2 + completion 10 + perfect 10 + first of the day 5.
      expect(body.xp).toMatchObject({ base: 2, completion: 10, perfect: 10, firstToday: 5 });
      expect(body.xp.total).toBe(27);
      // Lesson 2 + perfect 2.
      expect(body.pearls).toBe(4);
      expect(body.streak).toMatchObject({ currentLength: 1, extendedToday: true });
      // Lesson 8 + perfect 4 + an active streak 4; the goal (50) is not met yet.
      expect(body.tree).toMatchObject({ gpBefore: 0, gpAwarded: 16, gpAfter: 16, stageAfter: 0 });
      expect(body.dailyGoal).toEqual({ targetXp: 50, earnedXp: 27, met: false });
      expect(body.nextSuggestion.kind).toBe('lesson');
      expect(body.questProgress).toEqual([]);
    });

    it('earns a streak freeze on the 10th day of a streak (03 GM-3, 07 GQ26)', async () => {
      // Yesterday on the learner's clock (UTC+6, the offset every body here sends).
      const yesterday = new Date(Date.now() + 360 * 60_000 - 86_400_000).toISOString().slice(0, 10);
      await seedStreak(db, LEARNER, {
        currentLength: 9,
        longestLength: 9,
        lastActiveDate: yesterday,
      });
      const res = await complete(await answeredSession(), randomUUID());
      expect(res.statusCode, res.body).toBe(200);
      const body = CompleteSessionResponse.parse(res.json());
      expect(body.streak).toMatchObject({ currentLength: 10, freezesHeld: 1 });
    });

    describe('AQ30 (P131): the day a completion earns is inside [max(now − 7 d, session start), now]', () => {
      const DAY = 86_400_000;
      const at = (ms: number) => ({
        ...completeBody(),
        clientCompletedAt: new Date(ms).toISOString(),
      });
      /** Local days (UTC+6) an instant `ago` before now can fall on while the test runs. */
      const daysAround = (before: number, after: number, ago: number) =>
        new Set([localDate(before - ago, 360), localDate(after - ago, 360)]);

      /**
       * A session row whose recorded start is `startedAgo` in the past — one replayed
       * from an offline pack, or made before P131 — answered correctly online.
       */
      async function answeredOldSession(startedAgo: number): Promise<string> {
        const session = await createLessonSession(db, {
          userId: LEARNER,
          lessonId: SEED_IDS.completableLesson,
          lessonVersion: 1,
          mode: 'normal',
          itemCount: 1,
          srsInjected: 0,
          itemIds: [SEED_IDS.completableExercise],
          startedAt: new Date(Date.now() - startedAgo).toISOString(),
          clientTzOffsetMinutes: 360,
        });
        const answered = await app.inject({
          method: 'POST',
          url: `/v1/learn/lesson-sessions/${session.id}/answers`,
          headers: headers(randomUUID()),
          payload: { ...answerBody('a'), itemId: SEED_IDS.completableExercise },
        });
        expect(answered.statusCode, answered.body).toBe(201);
        return session.id;
      }

      it('lands an online completion sent 3 days back on the day the session was created: today (P131 (1))', async () => {
        const before = Date.now();
        const sessionId = await answeredSession();
        const res = await complete(sessionId, randomUUID(), at(before - 3 * DAY));
        const after = Date.now();
        expect(res.statusCode, res.body).toBe(200);
        const body = CompleteSessionResponse.parse(res.json());
        // Clamped, not refused: the lesson earns in full, on the day it was really played.
        expect(body.xp.total).toBe(27);
        expect(daysAround(before, after, 0)).toContain(body.streak.lastActiveDate);
        expect(body.streak.extendedToday).toBe(true);
      });

      it('cannot fill yesterday from an online session either', async () => {
        const before = Date.now();
        // Last active two days ago: completing "yesterday" would extend the streak to 4.
        await seedStreak(db, LEARNER, {
          currentLength: 3,
          longestLength: 3,
          lastActiveDate: localDate(before - 2 * DAY, 360),
        });
        const res = await complete(await answeredSession(), randomUUID(), at(before - DAY));
        expect(res.statusCode, res.body).toBe(200);
        const body = CompleteSessionResponse.parse(res.json());
        expect(daysAround(before, Date.now(), 0)).toContain(body.streak.lastActiveDate);
        // Today, two days after the last active day: the streak is not extended.
        expect(body.streak.currentLength).toBe(1);
        expect(body.streak.longestLength).toBe(3);
      });

      it('lands a completion from a clock set forward on today, not tomorrow', async () => {
        const before = Date.now();
        const res = await complete(await answeredSession(), randomUUID(), at(before + 2 * DAY));
        const after = Date.now();
        expect(res.statusCode, res.body).toBe(200);
        const body = CompleteSessionResponse.parse(res.json());
        expect(daysAround(before, after, 0)).toContain(body.streak.lastActiveDate);
      });

      it('keeps a completion after its recorded start, inside the window, on its own day (P39)', async () => {
        const threeDaysAgo = Date.now() - 3 * DAY;
        const res = await complete(
          await answeredOldSession(4 * DAY),
          randomUUID(),
          at(threeDaysAgo),
        );
        expect(res.statusCode, res.body).toBe(200);
        const body = CompleteSessionResponse.parse(res.json());
        expect(body.streak.lastActiveDate).toBe(localDate(threeDaysAgo, 360));
      });

      it('cannot fill a missed day older than the window: it is clamped, and still earns', async () => {
        // Last active 9 days ago; a completion dated 8 days ago would extend the streak to 6.
        const before = Date.now();
        await seedStreak(db, LEARNER, {
          currentLength: 5,
          longestLength: 5,
          lastActiveDate: localDate(before - 9 * DAY, 360),
        });
        const sessionId = await answeredOldSession(10 * DAY);
        const res = await complete(sessionId, randomUUID(), at(before - 8 * DAY));
        const after = Date.now();
        expect(res.statusCode, res.body).toBe(200);
        const body = CompleteSessionResponse.parse(res.json());
        // The lesson is not refused: its XP stands (I4), on the window's first day.
        expect(body.xp.total).toBeGreaterThan(0);
        expect(daysAround(before, after, MAX_CLIENT_LAG_MS)).toContain(body.streak.lastActiveDate);
        // That day is two after the last active one: no extension, and nothing lost.
        expect(body.streak.currentLength).toBe(1);
        expect(body.streak.longestLength).toBe(5);
        expect(body.streak.previousLengthForRepair).toBe(5);
      });
    });

    it('keeps every ledger equal to its rollup (11 §8.2)', async () => {
      await complete(await answeredSession(), randomUUID());
      await complete(await answeredSession(), randomUUID());
      const t = await learnerRewardTotals(db, LEARNER);
      expect(t.xpEvents).toBeGreaterThan(0);
      expect(t.xpTotal).toBe(t.xpEvents);
      expect(t.xpDaily).toBe(t.xpEvents);
      expect(t.treeGp).toBe(t.gpEvents);
      expect(t.walletPearls).toBe(t.pearlTransactions);
    });

    it('does not pay the first-of-the-day bonus or the streak twice in a day', async () => {
      await complete(await answeredSession(), randomUUID());
      const second = CompleteSessionResponse.parse(
        (await complete(await answeredSession(), randomUUID())).json(),
      );
      expect(second.xp.firstToday).toBe(0);
      expect(second.streak.currentLength).toBe(1);
      // Lesson 8 + perfect 4 only: the streak GP is once a day.
      expect(second.tree?.gpAwarded).toBe(12);
    });

    it('replays a repeated Idempotency-Key without awarding twice', async () => {
      const sessionId = await answeredSession();
      const key = randomUUID();
      const payload = completeBody();
      const first = await complete(sessionId, key, payload);
      const before = await learnerRewardTotals(db, LEARNER);
      const second = await complete(sessionId, key, payload);
      expect(second.statusCode).toBe(first.statusCode);
      expect(second.json()).toEqual(first.json());
      expect(await learnerRewardTotals(db, LEARNER)).toEqual(before);
    });

    it('refuses a second completion under a new key, and awards nothing', async () => {
      // The in-memory key cache is gone after a restart; the database claim is what
      // actually stops a double award.
      const sessionId = await answeredSession();
      await complete(sessionId, randomUUID());
      const before = await learnerRewardTotals(db, LEARNER);
      const again = await complete(sessionId, randomUUID());
      expect(again.statusCode).toBe(409);
      expect(again.json()).toMatchObject({ code: 'SESSION_ALREADY_COMPLETE' });
      expect(await learnerRewardTotals(db, LEARNER)).toEqual(before);
    });

    it('refuses a session whose items were not all answered, and leaves it completable', async () => {
      const created = await app.inject({
        method: 'POST',
        url: '/v1/learn/lesson-sessions',
        headers: headers(randomUUID()),
        payload: {
          lessonId: SEED_IDS.completableLesson,
          mode: 'normal',
          clientStartedAt: new Date().toISOString(),
          tzOffsetMinutes: 360,
        },
      });
      const { sessionId } = CreateSessionResponse.parse(created.json());

      const early = await complete(sessionId, randomUUID());
      expect(early.statusCode).toBe(422);
      expect(early.json()).toMatchObject({ code: 'SESSION_INCOMPLETE' });
      expect((await learnerRewardTotals(db, LEARNER)).xpEvents).toBe(0);

      await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${sessionId}/answers`,
        headers: headers(randomUUID()),
        payload: { ...answerBody('a'), itemId: SEED_IDS.completableExercise },
      });
      expect((await complete(sessionId, randomUUID())).statusCode).toBe(200);
    });

    it('scores from the answers the server recorded, not the client summary (I8)', async () => {
      const sessionId = await answeredSession();
      // A wrong first answer was never sent; the client claims ten correct items.
      const inflated = {
        ...completeBody(),
        answers: Array.from({ length: 10 }, () => completeBody().answers[0]!),
      };
      const body = CompleteSessionResponse.parse(
        (await complete(sessionId, randomUUID(), inflated)).json(),
      );
      expect(body.xp.base).toBe(2);
    });

    it("404s another learner's session", async () => {
      const sessionId = await answeredSession();
      const other = await startGuest();
      const res = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${sessionId}/complete`,
        headers: headers(randomUUID(), other.accessToken),
        payload: completeBody(),
      });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ code: 'SESSION_NOT_FOUND' });
    });

    it('requires an Idempotency-Key', async () => {
      const res = await complete(await answeredSession(), undefined);
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: 'IDEMPOTENCY_KEY_REQUIRED' });
    });

    it('401s without an access token', async () => {
      const sessionId = await answeredSession();
      const res = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${sessionId}/complete`,
        headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() },
        payload: completeBody(),
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('T-026a · SRS injection, hearts and combo', () => {
    const MCQ = {
      skillKey: 'vocabulary',
      prompt: { bn: 'কোনটি?', en: 'Which one?' },
      options: [
        { id: 'a', text: 'Hilsa' },
        { id: 'b', text: 'Prawn' },
        { id: 'c', text: 'Carp' },
      ],
    };

    const daysAgo = (days: number): string =>
      new Date(Date.now() - days * 86_400_000).toISOString();

    async function seedDueMcq(dueAt: string): Promise<{ cardId: string; exerciseId: string }> {
      const { senseId } = await seedReviewSense(db);
      const exerciseId = randomUUID();
      await seedReviewExercise(db, {
        id: exerciseId,
        type: 'mcq_text',
        senseId,
        payload: MCQ,
        answerKey: { exerciseId, type: 'mcq_text', correct: 'a', alternates: [] },
      });
      const cardId = await seedReviewCard(db, {
        userId: LEARNER,
        wordSenseId: senseId,
        state: 'review',
        dueAt,
        scheduledDays: 3,
        reps: 1,
        direction: 'recognition',
      });
      return { cardId, exerciseId };
    }

    async function openLesson(lessonId: string): Promise<CreateSessionResponse> {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/learn/lesson-sessions',
        headers: headers(randomUUID()),
        payload: {
          lessonId,
          mode: 'normal',
          clientStartedAt: new Date().toISOString(),
          tzOffsetMinutes: 360,
        },
      });
      expect(res.statusCode, res.body).toBe(201);
      return CreateSessionResponse.parse(res.json());
    }

    async function submit(
      sessionId: string,
      itemId: string,
      optionId: string,
      attemptNo = 1,
      key: string = randomUUID(),
    ) {
      const payload = { ...answerBody(optionId), itemId, attemptNo };
      const res = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${sessionId}/answers`,
        headers: headers(key),
        payload,
      });
      return { res, payload, key };
    }

    it('injects the most overdue gradeable card and stores the queue', async () => {
      const now = Date.now();
      const oldest = await seedDueMcq(new Date(now - 3 * 3_600_000).toISOString());
      await seedDueMcq(new Date(now - 2 * 3_600_000).toISOString());
      await seedDueMcq(new Date(now - 3_600_000).toISOString());

      const session = await createSession();
      expect(session.srsInjected).toBe(1);
      expect(session.items.map((item) => item.source)).toEqual(['new', 'srs_due', 'new']);
      expect(session.items[0]?.itemId).toBe(SEED_IDS.exercise);
      expect(session.items[1]?.itemId).toBe(oldest.exerciseId);
      expect(session.items[1]?.srsCardId).toBe(oldest.cardId);
      expect(session.items[2]?.itemId).toBe(SEED_IDS.unsupportedExercise);

      const stored = await findOpenSession(db, session.sessionId, LEARNER);
      expect(stored?.itemIds).toEqual(session.items.map((item) => item.itemId));
    });

    it('keeps a lesson with no due cards as its own items', async () => {
      const session = await createSession();
      expect(session.srsInjected).toBe(0);
      expect(session.items).toHaveLength(2);
      expect(session.items.every((item) => item.source === 'new')).toBe(true);
    });

    it('does not inject a due card whose exercise the app cannot render', async () => {
      const { senseId } = await seedReviewSense(db);
      // `speak_repeat` is not in CLIENT_RENDERED_TYPES (speaking is v0.2, `20 §4`).
      await seedReviewExercise(db, { type: 'speak_repeat', senseId, payload: {} });
      await seedReviewCard(db, {
        userId: LEARNER,
        wordSenseId: senseId,
        state: 'review',
        dueAt: new Date(Date.now() - 3_600_000).toISOString(),
        scheduledDays: 3,
        reps: 1,
      });
      const session = await createSession();
      expect(session.srsInjected).toBe(0);
      expect(session.items).toHaveLength(2);
    });

    it('clamps injected reviews so the queue never passes 18', async () => {
      const { lessonId, exerciseIds } = await seedLiveLesson(db, {
        unitId: SEED_IDS.unit,
        exerciseCount: 17,
      });
      await seedDueMcq(new Date(Date.now() - 2 * 3_600_000).toISOString());
      await seedDueMcq(new Date(Date.now() - 3_600_000).toISOString());

      const session = await openLesson(lessonId);
      expect(session.srsInjected).toBe(1);
      expect(session.items).toHaveLength(18);
      expect(session.items[0]?.itemId).toBe(exerciseIds[0]);
      expect(session.items[17]?.itemId).toBe(exerciseIds[16]);
      expect(
        session.items.filter((item) => item.source === 'new').map((item) => item.itemId),
      ).toEqual([...exerciseIds]);
    });

    it('rejects an item that is not in the stored queue', async () => {
      const session = await createSession();
      const { senseId } = await seedReviewSense(db);
      const outsider = await seedReviewExercise(db, {
        type: 'mcq_text',
        senseId,
        payload: MCQ,
        answerKey: { exerciseId: randomUUID(), type: 'mcq_text', correct: 'a', alternates: [] },
      });
      const { res } = await submit(session.sessionId, outsider, 'a');
      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ code: 'SESSION_ITEM_NOT_IN_QUEUE' });
    });

    it('grades a review item that was injected into the queue', async () => {
      const due = await seedDueMcq(new Date(Date.now() - 3_600_000).toISOString());
      const session = await createSession();
      const item = session.items.find((candidate) => candidate.source === 'srs_due');
      expect(item?.itemId).toBe(due.exerciseId);

      const { res } = await submit(session.sessionId, due.exerciseId, 'a');
      expect(res.statusCode, res.body).toBe(201);
      expect(SubmitAnswerResponse.parse(res.json()).correct).toBe(true);
      const reviews = await learnerReviews(db, LEARNER);
      expect(reviews.map((review) => review.exerciseId)).toContain(due.exerciseId);
    });

    it('falls back to the lesson exercises when item_ids was never stored', async () => {
      const session = await createLessonSession(db, {
        userId: LEARNER,
        lessonId: SEED_IDS.lesson,
        lessonVersion: 1,
        mode: 'normal',
        itemCount: 2,
        srsInjected: 0,
        startedAt: new Date().toISOString(),
        clientTzOffsetMinutes: 360,
      });
      const { res } = await submit(session.id, SEED_IDS.exercise, 'a');
      expect(res.statusCode, res.body).toBe(201);

      const outsider = randomUUID();
      const missing = await submit(session.id, outsider, 'a');
      expect(missing.res.statusCode).toBe(422);
      expect(missing.res.json()).toMatchObject({ code: 'SESSION_ITEM_NOT_IN_QUEUE' });
    });

    it('loses a heart on the second wrong answer once the account is past the grace', async () => {
      await setAccountCreatedAt(db, LEARNER, daysAgo(4));
      const session = await createSession();
      expect(session.hearts).toMatchObject({ enabled: true, hearts: 5 });

      const first = await submit(session.sessionId, SEED_IDS.exercise, 'b', 1);
      expect(first.res.statusCode, first.res.body).toBe(201);
      expect(SubmitAnswerResponse.parse(first.res.json()).hearts.hearts).toBe(5);
      expect((await findOpenSession(db, session.sessionId, LEARNER))?.heartsLost).toBe(0);

      const second = await submit(session.sessionId, SEED_IDS.exercise, 'b', 2);
      expect(second.res.statusCode, second.res.body).toBe(201);
      expect(SubmitAnswerResponse.parse(second.res.json()).hearts.hearts).toBe(4);
      expect((await findOpenSession(db, session.sessionId, LEARNER))?.heartsLost).toBe(1);
    });

    it('does not spend a heart for an account younger than the grace period', async () => {
      await setAccountCreatedAt(db, LEARNER, daysAgo(2));
      const session = await createSession();
      expect(session.hearts.enabled).toBe(false);

      const answered = await submit(session.sessionId, SEED_IDS.exercise, 'b', 2);
      expect(answered.res.statusCode, answered.res.body).toBe(201);
      const body = SubmitAnswerResponse.parse(answered.res.json());
      expect(body.hearts).toMatchObject({ enabled: false, hearts: null });
      expect((await findOpenSession(db, session.sessionId, LEARNER))?.heartsLost).toBe(0);
    });

    it('refuses OUT_OF_HEARTS before recording anything', async () => {
      await setAccountCreatedAt(db, LEARNER, daysAgo(4));
      const session = await createSession();
      await saveHeartsState(db, LEARNER, {
        hearts: 0,
        lastRefillAt: new Date().toISOString(),
        unlimitedUntil: null,
      });

      const { res } = await submit(session.sessionId, SEED_IDS.exercise, 'a');
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ code: 'OUT_OF_HEARTS' });
      expect(await learnerReviews(db, LEARNER)).toHaveLength(0);
    });

    it('refuses EXERCISE_TARGET_MISSING before any write (EXT-1 / DBQ11)', async () => {
      const { lessonId, exerciseIds } = await seedLiveLesson(db, {
        unitId: SEED_IDS.unit,
        exerciseCount: 1,
      });
      const exerciseId = exerciseIds[0] as string;
      await clearExerciseCardTarget(db, exerciseId);

      const created = await app.inject({
        method: 'POST',
        url: '/v1/learn/lesson-sessions',
        headers: headers(randomUUID()),
        payload: {
          lessonId,
          mode: 'normal',
          clientStartedAt: new Date().toISOString(),
          tzOffsetMinutes: 360,
        },
      });
      expect(created.statusCode, created.body).toBe(201);
      const session = CreateSessionResponse.parse(created.json());

      const res = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/answers`,
        headers: headers(randomUUID()),
        payload: {
          itemId: exerciseId,
          answer: { kind: 'option', optionId: 'a' },
          elapsedMs: 2400,
          attemptNo: 1,
          usedHint: false,
          usedExplain: false,
          clientTs: new Date().toISOString(),
          tzOffsetMinutes: 360,
        },
      });
      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ code: 'EXERCISE_TARGET_MISSING' });
      expect(await learnerReviews(db, LEARNER)).toHaveLength(0);
    });

    it('does not refuse when a refill has restored a heart', async () => {
      await setAccountCreatedAt(db, LEARNER, daysAgo(4));
      const session = await createSession();
      await saveHeartsState(db, LEARNER, {
        hearts: 0,
        lastRefillAt: new Date(Date.now() - C.hearts.refillMs).toISOString(),
        unlimitedUntil: null,
      });
      const { res } = await submit(session.sessionId, SEED_IDS.exercise, 'a');
      expect(res.statusCode, res.body).toBe(201);
    });

    it('does not spend a second heart when the same answer is replayed', async () => {
      await setAccountCreatedAt(db, LEARNER, daysAgo(4));
      const session = await createSession();
      const key = randomUUID();
      const first = await submit(session.sessionId, SEED_IDS.exercise, 'b', 2, key);
      expect(SubmitAnswerResponse.parse(first.res.json()).hearts.hearts).toBe(4);

      const replay = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/answers`,
        headers: headers(key),
        payload: first.payload,
      });
      expect(replay.statusCode).toBe(first.res.statusCode);
      expect(SubmitAnswerResponse.parse(replay.json()).hearts.hearts).toBe(4);
      expect(await learnerReviews(db, LEARNER)).toHaveLength(1);
      expect((await findOpenSession(db, session.sessionId, LEARNER))?.heartsLost).toBe(1);
    });

    it('resets the combo when a wrong answer ends the run', async () => {
      const session = await createSession();
      let last = 1;
      for (let i = 0; i < 5; i++) {
        const { res } = await submit(session.sessionId, SEED_IDS.exercise, 'a');
        expect(res.statusCode, res.body).toBe(201);
        last = SubmitAnswerResponse.parse(res.json()).comboMultiplier;
      }
      expect(last).toBeCloseTo(1.05, 5);

      const wrong = await submit(session.sessionId, SEED_IDS.exercise, 'b');
      expect(SubmitAnswerResponse.parse(wrong.res.json()).comboMultiplier).toBe(1);
    });

    it('counts an injected review toward completion', async () => {
      const { lessonId, exerciseIds } = await seedLiveLesson(db, {
        unitId: SEED_IDS.unit,
        exerciseCount: 2,
      });
      const due = await seedDueMcq(new Date(Date.now() - 3_600_000).toISOString());
      const session = await openLesson(lessonId);
      expect(session.srsInjected).toBe(1);
      expect(session.items).toHaveLength(3);

      for (const itemId of exerciseIds) {
        const { res } = await submit(session.sessionId, itemId, 'a');
        expect(res.statusCode, res.body).toBe(201);
      }
      const early = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/complete`,
        headers: headers(randomUUID()),
        payload: {
          clientCompletedAt: new Date().toISOString(),
          tzOffsetMinutes: 360,
          answers: [
            {
              itemId: exerciseIds[0],
              correct: true,
              attempts: 1,
              elapsedMs: 2400,
              skillKey: 'vocabulary',
            },
          ],
        },
      });
      expect(early.statusCode).toBe(422);
      expect(early.json()).toMatchObject({ code: 'SESSION_INCOMPLETE' });

      const review = await submit(session.sessionId, due.exerciseId, 'a');
      expect(review.res.statusCode, review.res.body).toBe(201);
      const done = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/complete`,
        headers: headers(randomUUID()),
        payload: {
          clientCompletedAt: new Date().toISOString(),
          tzOffsetMinutes: 360,
          answers: [
            {
              itemId: due.exerciseId,
              correct: true,
              attempts: 1,
              elapsedMs: 2400,
              skillKey: 'vocabulary',
            },
          ],
        },
      });
      expect(done.statusCode, done.body).toBe(200);
    });
  });

  describe('the five T-027 exercise types (07 §3.2)', () => {
    it('grades each type right and wrong, and completes once all five are right', async () => {
      const { lessonId, ids } = await seedTypedLesson(db, { unitId: SEED_IDS.unit });
      const created = await app.inject({
        method: 'POST',
        url: '/v1/learn/lesson-sessions',
        headers: headers(randomUUID()),
        payload: {
          lessonId,
          mode: 'normal',
          clientStartedAt: new Date().toISOString(),
          tzOffsetMinutes: 360,
        },
      });
      expect(created.statusCode, created.body).toBe(201);
      const { sessionId, items } = CreateSessionResponse.parse(created.json());
      expect(items.map((i) => i.exercise.type).sort()).toEqual([
        'fill_blank',
        'match_pairs',
        'mcq_audio',
        'mcq_text',
        'tap_build',
      ]);

      const send = async (type: string, answer: Record<string, unknown>) => {
        const res = await app.inject({
          method: 'POST',
          url: `/v1/learn/lesson-sessions/${sessionId}/answers`,
          headers: headers(randomUUID()),
          payload: { ...answerBody('a'), itemId: ids[type], answer },
        });
        expect(res.statusCode, res.body).toBe(201);
        return SubmitAnswerResponse.parse(res.json());
      };

      const wrong: [string, Record<string, unknown>][] = [
        ['mcq_text', { kind: 'option', optionId: 'b' }],
        ['mcq_audio', { kind: 'option', optionId: 'a' }],
        ['match_pairs', { kind: 'pairs', pairs: { l1: 'r2', l2: 'r1', l3: 'r3' } }],
        ['tap_build', { kind: 'sequence', tokenIds: ['t1', 't2', 't4'] }],
        ['fill_blank', { kind: 'option', optionId: 'c2' }],
      ];
      for (const [type, answer] of wrong) expect((await send(type, answer)).correct).toBe(false);

      const right: [string, Record<string, unknown>][] = [
        ['mcq_text', { kind: 'option', optionId: 'a' }],
        ['mcq_audio', { kind: 'option', optionId: 'b' }],
        ['match_pairs', { kind: 'pairs', pairs: { l1: 'r1', l2: 'r2', l3: 'r3' } }],
        ['tap_build', { kind: 'sequence', tokenIds: ['t1', 't2', 't3'] }],
        ['fill_blank', { kind: 'text', text: ' Went ' }],
      ];
      for (const [type, answer] of right) expect((await send(type, answer)).correct).toBe(true);

      const done = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${sessionId}/complete`,
        headers: headers(randomUUID()),
        payload: {
          clientCompletedAt: new Date().toISOString(),
          tzOffsetMinutes: 360,
          answers: [
            {
              itemId: ids['mcq_text'],
              correct: true,
              attempts: 2,
              elapsedMs: 2000,
              skillKey: 'vocabulary',
            },
          ],
        },
      });
      expect(done.statusCode, done.body).toBe(200);
      // Five items right, five mistakes along the way: no perfect bonus.
      expect(CompleteSessionResponse.parse(done.json()).xp.perfect).toBe(0);
    });
  });

  describe('GET /v1/me/export (T-058)', () => {
    it("exports the learner's own progress as the ExportBundle contract", async () => {
      const created = await app.inject({
        method: 'POST',
        url: '/v1/learn/lesson-sessions',
        headers: headers(randomUUID()),
        payload: {
          lessonId: SEED_IDS.completableLesson,
          mode: 'normal',
          clientStartedAt: new Date().toISOString(),
          tzOffsetMinutes: 360,
        },
      });
      const { sessionId } = CreateSessionResponse.parse(created.json());
      await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${sessionId}/answers`,
        headers: headers(randomUUID()),
        payload: { ...answerBody('a'), itemId: SEED_IDS.completableExercise },
      });
      await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${sessionId}/complete`,
        headers: headers(randomUUID()),
        payload: {
          clientCompletedAt: new Date().toISOString(),
          tzOffsetMinutes: 360,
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

      const res = await app.inject({ method: 'GET', url: '/v1/me/export', headers: headers() });
      expect(res.statusCode, res.body).toBe(200);
      const bundle = ExportBundle.parse(res.json());
      expect(bundle.account).toMatchObject({ id: LEARNER, isGuest: true, email: null });
      expect(bundle.progress.totalXp).toBe(27);
      expect(bundle.progress.lessons).toHaveLength(1);
      expect(bundle.progress.trees).toHaveLength(1);
      expect(bundle.srsCards[0]?.lemma).toBe('hilsa');
      expect(bundle.notes).toEqual([]);
    });

    it('refuses a format v0.1 does not export', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/me/export?format=csv',
        headers: headers(),
      });
      expect(res.statusCode).toBe(422);
    });

    it('is 401 with no token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v1/me/export' });
      expect(res.statusCode).toBe(401);
    });
  });
});

/**
 * There is no teardown, on purpose. Every delete that reaches a ledger row is
 * rejected by the append-only trigger — deleting the fixture word cascades into
 * `tree_word_journal`, and deleting a learner cascades into `xp_events`. The fixture
 * is designed to be re-seedable instead (`seedMvp` upserts), and each test takes its
 * own learner. See DBQ5 in `06 §17`.
 */
