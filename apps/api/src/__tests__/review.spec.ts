import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { fixedClock, systemClock } from '@boro/learning-engine';
import { AuthResponse, ReviewQueueResponse } from '@boro/schemas';
import {
  SEED_IDS,
  createDb,
  seedLearner,
  seedMvp,
  seedReviewCard,
  seedReviewExercise,
  seedReviewSense,
  seedReviewSkill,
  seedReviewTeaching,
  setLearnerReviewContext,
  type Database,
  type ReviewCardSeed,
} from '@boro/db';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { AuthController, MeController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { ReviewController } from '../modules/review/review.controller.js';
import { ReviewService } from '../modules/review/review.service.js';
import { GradeService } from '../modules/review/grade.service.js';
import { GRADE_SERVICE, REVIEW_SERVICE } from '../modules/review/review.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/**
 * `GET /v1/review/queue` against a real Postgres.
 *
 * The clock is pinned. "Today" is the learner's zone at that instant, not the
 * zone of the machine running the test — Auckland below is a day away from both
 * UTC and Asia/Dhaka at `NOW`, which is the bug the offset exists to prevent.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;

if (DATABASE_URL === undefined) {
  console.warn('review.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

/** 2026-11-18 02:00 UTC. Auckland is 15:00 on the 18th; Dhaka is 08:00 on the 18th. */
const NOW = Date.parse('2026-11-18T02:00:00.000Z');
const DAY = 86_400_000;
const at = (plusMs: number): string => new Date(NOW + plusMs).toISOString();

const PROMPT = { bn: 'ইংরেজিতে লেখো', en: 'Write it in English' };
const ANSWER = { correct: 'SENTINEL_ANSWER_KEY' };

function exercisePayload(type: string): Record<string, unknown> {
  const base = { skillKey: 'vocabulary', prompt: PROMPT };
  if (type === 'mcq_image' || type === 'mcq_text') {
    return {
      ...base,
      options: [
        { id: 'a', text: 'Hilsa' },
        { id: 'b', text: 'Prawn' },
        { id: 'c', text: 'Carp' },
      ],
    };
  }
  if (type === 'match_pairs') {
    const side = [
      { id: 'a', text: 'Hilsa' },
      { id: 'b', text: 'Prawn' },
      { id: 'c', text: 'Carp' },
    ];
    return { ...base, left: side, right: side };
  }
  if (type === 'fill_blank') return { ...base, template: 'The ___ swims.' };
  if (type === 'type_translate_en') return { ...base, sourceBn: 'ইলিশ' };
  return base;
}

let ipCounter = 0;
const freshIp = (): string => {
  ipCounter += 1;
  return `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
};

async function buildApp(db: Database): Promise<NestFastifyApplication> {
  @Module({
    controllers: [AuthController, MeController, ReviewController],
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
        provide: REVIEW_SERVICE,
        useFactory: (): ReviewService => new ReviewService(db, fixedClock(NOW)),
      },
      {
        provide: GRADE_SERVICE,
        useFactory: (): GradeService => new GradeService(db, fixedClock(NOW)),
      },
      AuthGuard,
      OptionalAuthGuard,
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

describeDb('T-030a · GET /v1/review/queue', () => {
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

  async function register(): Promise<{ accessToken: string; userId: string }> {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      remoteAddress: freshIp(),
      headers: { 'content-type': 'application/json' },
      payload: {
        email: `review-${randomUUID()}@example.com`,
        password: 'correct horse battery',
        displayName: 'ইলিশ',
        deviceInstallId: randomUUID(),
      },
    });
    expect(res.statusCode, res.body).toBe(201);
    const body = AuthResponse.parse(res.json());
    return { accessToken: body.tokens.accessToken, userId: body.user.id };
  }

  async function getQueue(
    accessToken: string | undefined,
    limit?: number,
  ): Promise<{ statusCode: number; body: string; json: () => Record<string, unknown> }> {
    const url = limit === undefined ? '/v1/review/queue' : `/v1/review/queue?limit=${limit}`;
    const res = await app.inject({
      method: 'GET',
      url,
      headers: accessToken !== undefined ? { authorization: `Bearer ${accessToken}` } : {},
    });
    return { statusCode: res.statusCode, body: res.body, json: () => res.json() };
  }

  async function sense(): Promise<string> {
    return (await seedReviewSense(db)).senseId;
  }

  async function exercise(
    type: string,
    target: { senseId?: string | null; skillId?: string | null },
    extra: { id?: string; irtDifficulty?: number; medianElapsedMs?: number } = {},
  ): Promise<string> {
    return seedReviewExercise(db, {
      type,
      senseId: target.senseId ?? null,
      skillId: target.skillId ?? null,
      payload: exercisePayload(type),
      answerKey: ANSWER,
      ...extra,
    });
  }

  async function card(userId: string, fields: Omit<ReviewCardSeed, 'userId'>): Promise<string> {
    return seedReviewCard(db, {
      state: 'learning',
      dueAt: at(-DAY),
      scheduledDays: 1,
      ...fields,
      userId,
    });
  }

  it('rejects a request with no token', async () => {
    const res = await getQueue(undefined);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('rejects a limit outside 1..40', async () => {
    const { accessToken } = await register();
    const high = await getQueue(accessToken, 41);
    expect(high.statusCode).toBe(422);
    expect(high.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
    const low = await getQueue(accessToken, 0);
    expect(low.statusCode).toBe(422);
    expect(low.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('returns an empty queue and the default new-card allowance', async () => {
    const { accessToken } = await register();
    const res = await getQueue(accessToken);
    expect(res.statusCode, res.body).toBe(200);
    expect(ReviewQueueResponse.parse(res.json())).toEqual({
      cards: [],
      dueTotal: 0,
      newAvailable: 0,
      // daily goal 50 → clamp(round(50 / 5), 5, 25) = 10, none introduced.
      newCardsAllowedToday: 10,
    });
  });

  it('orders by overdue ratio, so the shorter interval wins while less late', async () => {
    const { accessToken, userId } = await register();
    // 1 day late on a 2-day interval (ratio 0.5) beats 4 days late on a 10-day
    // interval (ratio 0.4). Absolute lateness is the wrong sort.
    const shortSense = await sense();
    const longSense = await sense();
    const shortExercise = await exercise(
      'type_translate_en',
      { senseId: shortSense },
      {
        irtDifficulty: -1.2,
        medianElapsedMs: 4200,
      },
    );
    await exercise('type_translate_en', { senseId: longSense });
    const short = await card(userId, {
      wordSenseId: shortSense,
      state: 'review',
      scheduledDays: 2,
      dueAt: at(-1 * DAY),
      lastReviewAt: at(-3 * DAY),
    });
    const long = await card(userId, {
      wordSenseId: longSense,
      state: 'relearning',
      scheduledDays: 10,
      dueAt: at(-4 * DAY),
    });

    const res = await getQueue(accessToken);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.body).not.toContain('SENTINEL_ANSWER_KEY');
    const body = ReviewQueueResponse.parse(res.json());
    expect(body.dueTotal).toBe(2);
    expect(body.cards.map((c) => c.card.id)).toEqual([short, long]);
    expect(body.cards[0]?.itemId).toBe(shortExercise);
    expect(body.cards[0]?.exercise.id).toBe(shortExercise);
    expect(body.cards[0]?.exercise.irtDifficulty).toBeCloseTo(-1.2, 5);
    expect(body.cards[0]?.card.lastReviewedAt).toBe(at(-3 * DAY));
    expect(body.cards[0]?.card.suspended).toBe(false);
  });

  it('caps the cards and still reports the full due total', async () => {
    const { accessToken, userId } = await register();
    const plan = [
      { lateDays: 2, scheduledDays: 1 },
      { lateDays: 1, scheduledDays: 1 },
      { lateDays: 1, scheduledDays: 10 },
    ];
    const ids: string[] = [];
    for (const item of plan) {
      const senseId = await sense();
      await exercise('type_translate_en', { senseId });
      ids.push(
        await card(userId, {
          wordSenseId: senseId,
          state: 'review',
          scheduledDays: item.scheduledDays,
          dueAt: at(-item.lateDays * DAY),
        }),
      );
    }

    const res = await getQueue(accessToken, 2);
    expect(res.statusCode, res.body).toBe(200);
    const body = ReviewQueueResponse.parse(res.json());
    expect(body.dueTotal).toBe(3);
    expect(body.cards).toHaveLength(2);
    expect(body.cards.map((c) => c.card.id)).toEqual([ids[0], ids[1]]);
  });

  it('defaults limit to 30 and accepts 40', async () => {
    const { accessToken, userId } = await register();
    const first = await seedReviewSense(db);
    const senses = [first.senseId];
    for (let ordinal = 2; ordinal <= 31; ordinal += 1) {
      senses.push((await seedReviewSense(db, { wordId: first.wordId, ordinal })).senseId);
    }
    for (const senseId of senses) {
      await exercise('type_translate_en', { senseId });
      await card(userId, { wordSenseId: senseId, state: 'learning', scheduledDays: 1 });
    }

    const omitted = await getQueue(accessToken);
    expect(omitted.statusCode, omitted.body).toBe(200);
    const byDefault = ReviewQueueResponse.parse(omitted.json());
    expect(byDefault.dueTotal).toBe(31);
    expect(byDefault.cards).toHaveLength(30);

    const raised = await getQueue(accessToken, 40);
    expect(raised.statusCode, raised.body).toBe(200);
    expect(ReviewQueueResponse.parse(raised.json()).cards).toHaveLength(31);
  }, 60_000);

  it('excludes a suspended card, a new card and a card that is not due yet', async () => {
    const { accessToken, userId } = await register();
    const dueSense = await sense();
    await exercise('type_translate_en', { senseId: dueSense });
    const due = await card(userId, {
      wordSenseId: dueSense,
      state: 'learning',
      scheduledDays: null,
    });

    const suspendedSense = await sense();
    await exercise('type_translate_en', { senseId: suspendedSense });
    await card(userId, {
      wordSenseId: suspendedSense,
      state: 'review',
      dueAt: at(-DAY),
      suspendedAt: at(-DAY),
    });

    const newSense = await sense();
    await exercise('type_translate_en', { senseId: newSense });
    await card(userId, {
      wordSenseId: newSense,
      state: 'new',
      dueAt: at(-DAY),
      scheduledDays: null,
    });

    const suspendedNew = await sense();
    await card(userId, {
      wordSenseId: suspendedNew,
      state: 'new',
      suspendedAt: at(-DAY),
    });

    const laterSense = await sense();
    await exercise('type_translate_en', { senseId: laterSense });
    await card(userId, { wordSenseId: laterSense, state: 'review', dueAt: at(DAY) });

    const res = await getQueue(accessToken);
    expect(res.statusCode, res.body).toBe(200);
    const body = ReviewQueueResponse.parse(res.json());
    expect(body.dueTotal).toBe(1);
    expect(body.cards.map((c) => c.card.id)).toEqual([due]);
    expect(body.cards[0]?.card.scheduledDays).toBe(0);
    expect(body.newAvailable).toBe(1);
    expect(body.newCardsAllowedToday).toBe(10);
  });

  it('gives a mature card a mature-set exercise and not the learning-only one', async () => {
    const { accessToken, userId } = await register();
    const senseId = await sense();
    await exercise('mcq_image', { senseId });
    const matureExercise = await exercise('fill_blank', { senseId });
    const id = await card(userId, {
      wordSenseId: senseId,
      state: 'review',
      scheduledDays: 21,
      dueAt: at(-DAY),
      maturedAt: at(-DAY),
    });

    const res = await getQueue(accessToken);
    expect(res.statusCode, res.body).toBe(200);
    const body = ReviewQueueResponse.parse(res.json());
    expect(body.cards).toHaveLength(1);
    expect(body.cards[0]?.card.id).toBe(id);
    expect(body.cards[0]?.exercise.type).toBe('fill_blank');
    // A typed gap carries its answer's length (P112), never the answer.
    expect(body.cards[0]?.exercise).toMatchObject({ gapLength: ANSWER.correct.length });
    expect(res.body).not.toContain(ANSWER.correct);
    expect(body.cards[0]?.itemId).toBe(matureExercise);
    expect(body.cards[0]?.card.maturedAt).toBe(at(-DAY));
  });

  it('rotates exercises with reps % n, in the type-list order', async () => {
    const { accessToken, userId } = await register();
    const senseId = await sense();
    // Type-list order, not id order: `mcq_image` is ahead of `match_pairs` in
    // `02 §6.4` even when its id sorts later. The unit test locks the id tie-break.
    const matchId = await exercise('match_pairs', { senseId });
    const imageId = await exercise('mcq_image', { senseId });

    const reps0 = await card(userId, {
      wordSenseId: senseId,
      direction: 'recognition',
      reps: 0,
    });
    const reps1 = await card(userId, {
      wordSenseId: senseId,
      direction: 'production',
      reps: 1,
    });
    const reps2 = await card(userId, {
      wordSenseId: senseId,
      direction: 'listening',
      reps: 2,
    });

    const res = await getQueue(accessToken);
    expect(res.statusCode, res.body).toBe(200);
    const byId = new Map(
      ReviewQueueResponse.parse(res.json()).cards.map((c) => [c.card.id, c.exercise.id]),
    );
    expect(byId.get(reps0)).toBe(imageId);
    expect(byId.get(reps1)).toBe(matchId);
    expect(byId.get(reps2)).toBe(imageId);
  });

  it('falls back to an unplaced type when no allowed type is live', async () => {
    const { accessToken, userId } = await register();
    const senseId = await sense();
    const text = await exercise('mcq_text', { senseId });
    await card(userId, { wordSenseId: senseId, state: 'learning' });

    const res = await getQueue(accessToken);
    expect(res.statusCode, res.body).toBe(200);
    const body = ReviewQueueResponse.parse(res.json());
    expect(body.cards).toHaveLength(1);
    expect(body.cards[0]?.exercise.type).toBe('mcq_text');
    expect(body.cards[0]?.itemId).toBe(text);
  });

  it('leaves a due card with no live exercise out of the queue and out of dueTotal', async () => {
    const { accessToken, userId } = await register();
    const servedSense = await sense();
    await exercise('type_translate_en', { senseId: servedSense });
    const served = await card(userId, { wordSenseId: servedSense });
    await card(userId, { wordSenseId: await sense(), scheduledDays: null });

    const res = await getQueue(accessToken);
    expect(res.statusCode, res.body).toBe(200);
    const body = ReviewQueueResponse.parse(res.json());
    // Nothing is capped, so the badge matches the session (07 §15 GQ12).
    expect(body.dueTotal).toBe(body.cards.length);
    expect(body.cards.map((c) => c.card.id)).toEqual([served]);
  });

  it('does not spend a slot on a due card that has no live exercise', async () => {
    const { accessToken, userId } = await register();
    // Most overdue, and unservable. It must not consume the only slot.
    await card(userId, {
      wordSenseId: await sense(),
      state: 'review',
      scheduledDays: 1,
      dueAt: at(-10 * DAY),
    });
    const firstSense = await sense();
    await exercise('type_translate_en', { senseId: firstSense });
    const first = await card(userId, {
      wordSenseId: firstSense,
      state: 'review',
      scheduledDays: 1,
      dueAt: at(-2 * DAY),
    });
    const secondSense = await sense();
    await exercise('type_translate_en', { senseId: secondSense });
    await card(userId, {
      wordSenseId: secondSense,
      state: 'review',
      scheduledDays: 1,
      dueAt: at(-DAY),
    });

    const res = await getQueue(accessToken, 1);
    expect(res.statusCode, res.body).toBe(200);
    const body = ReviewQueueResponse.parse(res.json());
    expect(body.dueTotal).toBe(2);
    expect(body.cards.map((c) => c.card.id)).toEqual([first]);
  });

  it('leaves phoneme and collocation cards out of the queue and out of dueTotal', async () => {
    const { accessToken, userId } = await register();
    await card(userId, { phoneme: '/p/', state: 'review', scheduledDays: 2 });
    await card(userId, {
      collocation: 'look up',
      state: 'review',
      scheduledDays: 2,
      direction: 'production',
    });

    const res = await getQueue(accessToken);
    expect(res.statusCode, res.body).toBe(200);
    const body = ReviewQueueResponse.parse(res.json());
    // No exercise target, so pickReviewExercise returns null (07 §15 GQ12).
    expect(body.dueTotal).toBe(0);
    expect(body.cards).toEqual([]);
  });

  it('caps one unit under maxPerSkill and still serves a card from another unit', async () => {
    const { accessToken, userId } = await register();
    const a1 = await seedReviewSense(db);
    const a2 = await seedReviewSense(db);
    const b1 = await seedReviewSense(db);

    const unitA = await seedReviewTeaching(db, {
      wordId: a1.wordId,
      senseId: a1.senseId,
      unitOrdinal: 1,
    });
    await seedReviewTeaching(db, {
      courseId: unitA.courseId,
      unitId: unitA.unitId,
      lessonId: unitA.lessonId,
      wordId: a2.wordId,
      senseId: a2.senseId,
    });
    await seedReviewTeaching(db, {
      courseId: unitA.courseId,
      wordId: b1.wordId,
      senseId: b1.senseId,
      unitOrdinal: 2,
    });

    await exercise('type_translate_en', { senseId: a1.senseId });
    await exercise('type_translate_en', { senseId: a2.senseId });
    await exercise('type_translate_en', { senseId: b1.senseId });

    // Ratios 3, 2 and 1. limit 2 → maxPerSkill = ceil(2 / 3) = 1.
    // One shared key would fill both slots from the first unit. Different units
    // are not capped together, so the second unit takes the slot the extra card
    // from the first unit would have kept.
    const fromFirst = await card(userId, {
      wordSenseId: a1.senseId,
      state: 'review',
      scheduledDays: 1,
      dueAt: at(-3 * DAY),
    });
    await card(userId, {
      wordSenseId: a2.senseId,
      state: 'review',
      scheduledDays: 1,
      dueAt: at(-2 * DAY),
    });
    const fromSecond = await card(userId, {
      wordSenseId: b1.senseId,
      state: 'review',
      scheduledDays: 1,
      dueAt: at(-DAY),
    });

    const res = await getQueue(accessToken, 2);
    expect(res.statusCode, res.body).toBe(200);
    const body = ReviewQueueResponse.parse(res.json());
    expect(body.dueTotal).toBe(3);
    expect(body.cards.map((c) => c.card.id)).toEqual([fromFirst, fromSecond]);
  });

  it('serves a skill card from that skill’s live exercises', async () => {
    const { accessToken, userId } = await register();
    const skillId = await seedReviewSkill(db, SEED_IDS.course);
    const decoy = await seedReviewSkill(db, SEED_IDS.course);
    const wanted = await exercise('type_translate_en', { skillId });
    await exercise('type_translate_en', { skillId: decoy });
    await card(userId, { skillId, state: 'learning' });

    const res = await getQueue(accessToken);
    expect(res.statusCode, res.body).toBe(200);
    const body = ReviewQueueResponse.parse(res.json());
    expect(body.cards).toHaveLength(1);
    expect(body.cards[0]?.itemId).toBe(wanted);
    expect(body.cards[0]?.card.skillId).toBe(skillId);
    expect(body.cards[0]?.card.wordSenseId).toBeNull();
  });

  it('drops newCardsAllowedToday only for cards introduced on the learner’s local day', async () => {
    const { accessToken, userId } = await register();
    await setLearnerReviewContext(db, userId, {
      timezone: 'Pacific/Auckland',
      dailyGoalXp: 50,
    });

    const before = ReviewQueueResponse.parse((await getQueue(accessToken)).json());
    expect(before.newCardsAllowedToday).toBe(10);

    // 10:00Z on the 17th is 23:00 on the 17th in Auckland. Local today is the 18th.
    await card(userId, {
      wordSenseId: await sense(),
      state: 'new',
      dueAt: null,
      introducedAt: '2026-11-17T10:00:00.000Z',
    });
    const yesterday = ReviewQueueResponse.parse((await getQueue(accessToken)).json());
    expect(yesterday.newCardsAllowedToday).toBe(10);
    expect(yesterday.newAvailable).toBe(1);
    expect(yesterday.cards).toEqual([]);

    // 14:00Z on the 17th is 03:00 on the 18th in Auckland — today. Not today in UTC
    // or in Asia/Dhaka, so a server-zone reading would not drop the allowance.
    await card(userId, {
      wordSenseId: await sense(),
      state: 'new',
      dueAt: null,
      introducedAt: '2026-11-17T14:00:00.000Z',
      direction: 'production',
    });
    const today = ReviewQueueResponse.parse((await getQueue(accessToken)).json());
    expect(today.newCardsAllowedToday).toBe(9);
    expect(today.newAvailable).toBe(2);
  });

  it('reports INTERNAL when a live exercise does not match the contract', async () => {
    const { accessToken, userId } = await register();
    const senseId = await sense();
    await seedReviewExercise(db, { type: 'mcq_image', senseId, payload: {}, answerKey: {} });
    await card(userId, { wordSenseId: senseId });

    const res = await getQueue(accessToken);
    expect(res.statusCode).toBe(500);
    expect(res.json()).toMatchObject({ code: 'INTERNAL' });
  });

  it('reports INTERNAL when users.timezone is not an IANA zone', async () => {
    const { accessToken, userId } = await register();
    await setLearnerReviewContext(db, userId, { timezone: 'Not/AZone' });
    const res = await getQueue(accessToken);
    expect(res.statusCode).toBe(500);
    expect(res.json()).toMatchObject({ code: 'INTERNAL' });
  });

  it('refuses a user id the guard did not just resolve, and a user with no profile', async () => {
    const review = app.get<ReviewService>(REVIEW_SERVICE);
    await expect(review.queue(randomUUID(), 30)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    const bare = await seedLearner(db, randomUUID());
    await expect(review.queue(bare, 30)).rejects.toMatchObject({ code: 'INTERNAL' });
  });
});
