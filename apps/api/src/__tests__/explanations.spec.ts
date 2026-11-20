import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { systemClock } from '@boro/learning-engine';
import { AuthResponse, Explanation, SubmitAnswerResponse } from '@boro/schemas';
import {
  SEED_IDS,
  createDb,
  learnerReviews,
  seedLiveLesson,
  seedMvp,
  seedSkillExplanation,
  type Database,
} from '@boro/db';
import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { IdempotencyInterceptor } from '../common/interceptors/idempotency.interceptor.js';
import { MemoryIdempotencyStore } from '../common/interceptors/memory-idempotency.store.js';
import { ExplanationsController } from '../modules/learn/explanations.controller.js';
import { LearnController } from '../modules/learn/learn.controller.js';
import { LearnService } from '../modules/learn/learn.service.js';
import { LEARN_SERVICE } from '../modules/learn/learn.tokens.js';
import { AuthController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/**
 * `GET /v1/learn/explanations/{id}` and the answer fields it fills (AQ28), against
 * a real Postgres. Skips loudly when `DATABASE_URL` is unset.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('explanations.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

let TOKEN = '';
let LEARNER = '';
let ipCounter = 0;
const freshIp = (): string => {
  ipCounter += 1;
  return `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
};

async function buildApp(db: Database): Promise<NestFastifyApplication> {
  @Module({
    controllers: [AuthController, LearnController, ExplanationsController],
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
  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalFilters(new ProblemFilter('https://boroeilish.com/problems'));
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

describeDb('T-029a · explanations', () => {
  let db: Database;
  let app: NestFastifyApplication;
  let lessonId = '';
  let firstItem = '';
  let secondItem = '';
  let tier1 = '';
  let tier2 = '';

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
    const lesson = await seedLiveLesson(db, { unitId: SEED_IDS.unit, exerciseCount: 2 });
    const a = lesson.exerciseIds[0];
    const b = lesson.exerciseIds[1];
    if (a === undefined || b === undefined) throw new Error('fixture lesson is short an exercise');
    lessonId = lesson.lessonId;
    firstItem = a;
    secondItem = b;
    const standard = await seedSkillExplanation(db, {
      courseId: SEED_IDS.course,
      tier: 1,
      exerciseIds: [a, b],
      examples: [
        { en: 'I have a fish.', bn: 'আমার একটা মাছ আছে।', audioId: 'clip-1' },
        { en: '', bn: 'খালি' },
        'nope',
        { en: 'She has an idea.', bn: 'তার একটা আইডিয়া আছে।' },
      ],
    });
    const simpler = await seedSkillExplanation(db, {
      courseId: SEED_IDS.course,
      skillId: standard.skillId,
      tier: 2,
      rule: { bn: 'একটা জিনিসের আগে a বসে।', en: 'Put a before one thing.' },
    });
    tier1 = standard.explanationId;
    tier2 = simpler.explanationId;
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
    expect(res.statusCode, res.body).toBe(200);
    const body = AuthResponse.parse(res.json());
    expect(body.user.isGuest).toBe(true);
    LEARNER = body.user.id;
    TOKEN = body.tokens.accessToken;
  });

  const auth = (key?: string): Record<string, string> => ({
    'content-type': 'application/json',
    authorization: `Bearer ${TOKEN}`,
    ...(key !== undefined ? { 'idempotency-key': key } : {}),
  });

  async function openSession(): Promise<string> {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/learn/lesson-sessions',
      headers: auth(randomUUID()),
      payload: {
        lessonId,
        mode: 'normal',
        clientStartedAt: new Date().toISOString(),
        tzOffsetMinutes: 360,
      },
    });
    expect(res.statusCode, res.body).toBe(201);
    return res.json().sessionId as string;
  }

  function answerBody(itemId: string, optionId: string): Record<string, unknown> {
    return {
      itemId,
      answer: { kind: 'option', optionId },
      elapsedMs: 2400,
      attemptNo: 1,
      clientTs: new Date().toISOString(),
      tzOffsetMinutes: 360,
    };
  }

  async function answer(
    sessionId: string,
    itemId: string,
    optionId: string,
    key = randomUUID(),
    payload: Record<string, unknown> = answerBody(itemId, optionId),
  ) {
    const res = await app.inject({
      method: 'POST',
      url: `/v1/learn/lesson-sessions/${sessionId}/answers`,
      headers: auth(key),
      payload,
    });
    return { res, payload };
  }

  describe('GET /v1/learn/explanations/{id}', () => {
    it('returns the sheet for a guest, dropping examples that are not { en, bn }', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v1/learn/explanations/${tier1}`,
        headers: auth(),
      });
      expect(res.statusCode, res.body).toBe(200);
      const body = Explanation.parse(res.json());
      expect(body.id).toBe(tier1);
      expect(body.tier).toBe(1);
      expect(body.rule).toEqual({ bn: 'a/an দিয়ে একটা বোঝায়।', en: 'a/an means one.' });
      expect(body.examples).toEqual([
        { en: 'I have a fish.', bn: 'আমার একটা মাছ আছে।' },
        { en: 'She has an idea.', bn: 'তার একটা আইডিয়া আছে।' },
      ]);
      expect(body.bdErrorWarning).toEqual({
        bn: 'বাংলায় a/an বাদ পড়ে।',
        en: 'Bangla drops a/an.',
      });
    });

    it('returns tier 2, and nulls a warning that is missing a locale', async () => {
      const onlyBn = await seedSkillExplanation(db, {
        courseId: SEED_IDS.course,
        tier: 1,
        warningLocales: ['bn-BD'],
        examples: { en: 'not', bn: 'an array' },
      });
      const res = await app.inject({
        method: 'GET',
        url: `/v1/learn/explanations/${onlyBn.explanationId}`,
        headers: auth(),
      });
      expect(res.statusCode, res.body).toBe(200);
      const body = Explanation.parse(res.json());
      expect(body.bdErrorWarning).toBeNull();
      expect(body.examples).toEqual([]);

      const simpler = await app.inject({
        method: 'GET',
        url: `/v1/learn/explanations/${tier2}`,
        headers: auth(),
      });
      expect(Explanation.parse(simpler.json()).tier).toBe(2);
    });

    it('404s a draft, a missing id, a missing rule locale, and an empty rule', async () => {
      const draft = await seedSkillExplanation(db, { courseId: SEED_IDS.course, status: 'draft' });
      const half = await seedSkillExplanation(db, {
        courseId: SEED_IDS.course,
        ruleLocales: ['en'],
      });
      const blank = await seedSkillExplanation(db, {
        courseId: SEED_IDS.course,
        rule: { bn: '', en: 'still here' },
      });
      for (const id of [
        draft.explanationId,
        randomUUID(),
        half.explanationId,
        blank.explanationId,
      ]) {
        const res = await app.inject({
          method: 'GET',
          url: `/v1/learn/explanations/${id}`,
          headers: auth(),
        });
        expect(res.statusCode, res.body).toBe(404);
        expect(res.json()).toMatchObject({ code: 'EXPLANATION_NOT_FOUND' });
      }
    });

    it('401s without a token', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v1/learn/explanations/${tier1}`,
      });
      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject({ code: 'UNAUTHENTICATED' });
    });
  });

  describe('POST …/answers explanation fields', () => {
    it('keeps the button on a correct answer and auto-opens on the first wrong', async () => {
      const sessionId = await openSession();
      const rightRes = await answer(sessionId, firstItem, 'a');
      const right = SubmitAnswerResponse.parse(rightRes.res.json());
      expect(right.correct).toBe(true);
      expect(right.explanationId).toBe(tier1);
      expect(right.autoOpenExplanation).toBe(false);

      const key = randomUUID();
      const first = await answer(sessionId, firstItem, 'b', key);
      expect(first.res.statusCode, first.res.body).toBe(201);
      const wrong = SubmitAnswerResponse.parse(first.res.json());
      expect(wrong.explanationId).toBe(tier1);
      expect(wrong.autoOpenExplanation).toBe(true);

      // The same body: a new `clientTs` is a different request, not a retry.
      const replay = await answer(sessionId, firstItem, 'b', key, first.payload);
      expect(replay.res.statusCode).toBe(201);
      expect(replay.res.json()).toEqual(first.res.json());
      const reviews = await learnerReviews(db, LEARNER);
      expect(reviews.filter((row) => row.exerciseId === firstItem)).toHaveLength(2);
    });

    it('does not auto-open a second item of the skill, and opens tier 2 on a second miss of the first', async () => {
      const sessionId = await openSession();
      await answer(sessionId, firstItem, 'b');

      const other = SubmitAnswerResponse.parse(
        (await answer(sessionId, secondItem, 'b')).res.json(),
      );
      expect(other.correct).toBe(false);
      expect(other.explanationId).toBe(tier1);
      expect(other.autoOpenExplanation).toBe(false);

      const again = SubmitAnswerResponse.parse(
        (await answer(sessionId, firstItem, 'b')).res.json(),
      );
      expect(again.explanationId).toBe(tier2);
      expect(again.autoOpenExplanation).toBe(true);
    });

    it('falls back to tier 1 when the simpler sheet is not servable, and stays closed with no tier 1', async () => {
      const alone = await seedLiveLesson(db, { unitId: SEED_IDS.unit, exerciseCount: 1 });
      const item = alone.exerciseIds[0];
      if (item === undefined) throw new Error('fixture lesson has no exercise');
      const only = await seedSkillExplanation(db, {
        courseId: SEED_IDS.course,
        exerciseIds: [item],
      });
      const sessionId = (
        await app.inject({
          method: 'POST',
          url: '/v1/learn/lesson-sessions',
          headers: auth(randomUUID()),
          payload: {
            lessonId: alone.lessonId,
            mode: 'normal',
            clientStartedAt: new Date().toISOString(),
            tzOffsetMinutes: 360,
          },
        })
      ).json().sessionId as string;

      await answer(sessionId, item, 'b');
      const second = SubmitAnswerResponse.parse((await answer(sessionId, item, 'b')).res.json());
      expect(second.explanationId).toBe(only.explanationId);
      expect(second.autoOpenExplanation).toBe(true);

      const bare = await seedLiveLesson(db, { unitId: SEED_IDS.unit, exerciseCount: 1 });
      const bareItem = bare.exerciseIds[0];
      if (bareItem === undefined) throw new Error('fixture lesson has no exercise');
      await seedSkillExplanation(db, {
        courseId: SEED_IDS.course,
        status: 'draft',
        exerciseIds: [bareItem],
      });
      const bareSession = (
        await app.inject({
          method: 'POST',
          url: '/v1/learn/lesson-sessions',
          headers: auth(randomUUID()),
          payload: {
            lessonId: bare.lessonId,
            mode: 'normal',
            clientStartedAt: new Date().toISOString(),
            tzOffsetMinutes: 360,
          },
        })
      ).json().sessionId as string;
      const closed = SubmitAnswerResponse.parse(
        (await answer(bareSession, bareItem, 'b')).res.json(),
      );
      expect(closed.explanationId).toBeNull();
      expect(closed.autoOpenExplanation).toBe(false);
    });
  });
});
