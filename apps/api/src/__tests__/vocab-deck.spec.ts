import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { systemClock } from '@boro/learning-engine';
import { AuthResponse, GradeCardResponse, VocabDeckResponse } from '@boro/schemas';
import {
  createDb,
  learnerCards,
  learnerReviews,
  learnerRewardTotals,
  seedMvp,
  seedReviewCard,
  seedReviewExercise,
  seedReviewSense,
  seedVocabPack,
  setLearnerReviewContext,
  type Database,
  type SeededVocabPack,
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
import { GradeService } from '../modules/review/grade.service.js';
import { ReviewController } from '../modules/review/review.controller.js';
import { ReviewService } from '../modules/review/review.service.js';
import { GRADE_SERVICE, REVIEW_SERVICE } from '../modules/review/review.tokens.js';
import { VocabController } from '../modules/vocab/vocab.controller.js';
import { VocabService } from '../modules/vocab/vocab.service.js';
import { VOCAB_SERVICE } from '../modules/vocab/vocab.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/**
 * Vocabulary Lab deck study (P114) against a real Postgres:
 * `GET /v1/vocab/packs/{slug}/deck` and `POST /v1/review/senses/{senseId}/grade`.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('vocab-deck.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

const DAY = 86_400_000;
/** `07 §2.3`: clamp(round(50 / 5), 5, 25) = 10 new cards a day. */
const GOAL_XP = 50;
const NEW_PER_DAY = 10;

const mcqPayload = (lemma: string) => ({
  skillKey: 'vocabulary',
  prompt: { bn: `${lemma} মানে কী?`, en: `What does ${lemma} mean?` },
  options: [
    { id: 'a', text: `${lemma}-right` },
    { id: 'b', text: `${lemma}-wrong` },
    { id: 'c', text: `${lemma}-other` },
  ],
});

async function seedMcq(db: Database, senseId: string, lemma: string): Promise<string> {
  const id = randomUUID();
  await seedReviewExercise(db, {
    id,
    type: 'mcq_text',
    senseId,
    payload: mcqPayload(lemma),
    answerKey: { exerciseId: id, type: 'mcq_text', correct: 'a', alternates: [] },
  });
  return id;
}

describeDb('P114 · vocabulary deck study', () => {
  let db: Database;
  let app: NestFastifyApplication;
  let ip = 0;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 4 });
    await seedMvp(db);
    const clock = systemClock(() => Date.now());
    @Module({
      controllers: [AuthController, VocabController, ReviewController],
      providers: [
        {
          provide: AUTH_SERVICE,
          useFactory: (): AuthService =>
            new AuthService(
              db,
              clock,
              createTokenIssuer({ privateKeyPem: TEST_PRIVATE_KEY_PEM, accessTtlSeconds: 900 }),
              null,
              { refreshTtlSeconds: 90 * 24 * 3600 },
            ),
        },
        { provide: VOCAB_SERVICE, useFactory: (): VocabService => new VocabService(db, clock) },
        { provide: REVIEW_SERVICE, useFactory: (): ReviewService => new ReviewService(db, clock) },
        { provide: GRADE_SERVICE, useFactory: (): GradeService => new GradeService(db, clock) },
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
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalFilters(new ProblemFilter('https://boroeilish.com/problems'));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  async function guest(): Promise<{ token: string; userId: string }> {
    ip += 1;
    const g = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: `10.7.${(ip >> 8) & 255}.${ip & 255}`,
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    expect(g.statusCode, g.body).toBe(200);
    const body = AuthResponse.parse(g.json());
    await setLearnerReviewContext(db, body.user.id, { dailyGoalXp: GOAL_XP });
    return { token: body.tokens.accessToken, userId: body.user.id };
  }

  /**
   * Three words in pack order w1, w2, w3. w1 and w2 have an `mcq_text`; w3 has only
   * a `fill_blank`, which may not introduce a word (`07 §2.3`).
   */
  async function pack(): Promise<SeededVocabPack & { mcq: string[]; fillBlank: string }> {
    const tag = randomUUID().slice(0, 8);
    const seeded = await seedVocabPack(db, {
      slug: `deck-${tag}`,
      packType: 'frequency',
      title: { bn: 'ডেক', en: 'Deck' },
      words: [
        { lemma: `w1-${tag}`, ordinal: 1, withMnemonic: true },
        { lemma: `w2-${tag}`, ordinal: 2 },
        { lemma: `w3-${tag}`, ordinal: 3 },
      ],
    });
    const [s1, s2, s3] = seeded.senseIds;
    if (s1 === undefined || s2 === undefined || s3 === undefined) throw new Error('senses');
    const mcq = [await seedMcq(db, s1, `w1-${tag}`), await seedMcq(db, s2, `w2-${tag}`)];
    const fillBlank = await seedReviewExercise(db, { type: 'fill_blank', senseId: s3 });
    return { ...seeded, mcq, fillBlank };
  }

  const deck = async (slug: string, token: string) => {
    const res = await app.inject({
      method: 'GET',
      url: `/v1/vocab/packs/${slug}/deck`,
      headers: { authorization: `Bearer ${token}` },
    });
    return res;
  };

  const answer = (itemId: string, optionId = 'a') => ({
    itemId,
    answer: { kind: 'option', optionId },
    elapsedMs: 2400,
    attemptNo: 1,
    usedHint: false,
    usedExplain: false,
    clientTs: new Date().toISOString(),
    tzOffsetMinutes: 360,
  });

  const gradeNew = (senseId: string, token: string, body: object, key?: string) =>
    app.inject({
      method: 'POST',
      url: `/v1/review/senses/${senseId}/grade`,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
        ...(key === undefined ? {} : { 'idempotency-key': key }),
      },
      payload: body,
    });

  it('serves unstarted words with a recognition item, in pack order, without the key', async () => {
    const p = await pack();
    const { token } = await guest();
    const res = await deck(p.slug, token);
    expect(res.statusCode, res.body).toBe(200);
    const body = VocabDeckResponse.parse(res.json());
    expect(body.items.map((i) => i.kind)).toEqual(['new', 'new']);
    expect(body.items.map((i) => (i.kind === 'new' ? i.word.wordId : null))).toEqual([
      p.wordIds[0],
      p.wordIds[1],
    ]);
    expect(body.items.map((i) => i.itemId)).toEqual(p.mcq);
    const first = body.items[0];
    expect(first?.kind === 'new' && first.word.mnemonic?.body).toContain('মনে রাখো');
    expect(body.dueTotal).toBe(0);
    expect(body.newAvailable).toBe(2);
    expect(body.newCardsAllowedToday).toBe(NEW_PER_DAY);
    expect(body.nextDueAt).toBeNull();
    expect(body.pack.startedCount).toBe(0);
    // The answer key never leaves the server.
    expect(res.body).not.toContain('answerKey');
    expect(res.body).not.toContain('alternates');
  });

  it('creates the card on a first answer, pays GQ13, and replays a repeated key', async () => {
    const p = await pack();
    const { token, userId } = await guest();
    const senseId = p.senseIds[0] as string;
    const itemId = p.mcq[0] as string;
    const key = randomUUID();
    const body = answer(itemId);

    const res = await gradeNew(senseId, token, body, key);
    expect(res.statusCode, res.body).toBe(200);
    const graded = GradeCardResponse.parse(res.json());
    expect(graded.correct).toBe(true);
    expect(graded.xpAwarded).toBe(2);
    expect(graded.gpAwarded).toBe(1);
    expect(graded.card).toMatchObject({ wordSenseId: senseId, direction: 'recognition' });
    expect(graded.card.state).not.toBe('new');

    const cards = await learnerCards(db, userId);
    expect(cards).toHaveLength(1);
    const reviews = await learnerReviews(db, userId);
    expect(reviews).toHaveLength(1);
    expect(reviews[0]).toMatchObject({ stateBefore: 'new', exerciseId: itemId, sessionId: null });

    const totals = await learnerRewardTotals(db, userId);
    const replay = await gradeNew(senseId, token, body, key);
    expect(replay.json()).toEqual(res.json());
    expect(await learnerReviews(db, userId)).toHaveLength(1);
    expect(await learnerRewardTotals(db, userId)).toEqual(totals);

    // The word is started now: the deck offers only the next one.
    const after = VocabDeckResponse.parse((await deck(p.slug, token)).json());
    expect(after.items.map((i) => i.itemId)).toEqual([p.mcq[1]]);
    expect(after.pack.startedCount).toBe(1);
    expect(after.newCardsAllowedToday).toBe(NEW_PER_DAY - 1);
  });

  it('records a wrong first answer as a review with no XP and reveals the answer', async () => {
    const p = await pack();
    const { token, userId } = await guest();
    const res = await gradeNew(
      p.senseIds[0] as string,
      token,
      answer(p.mcq[0] as string, 'b'),
      randomUUID(),
    );
    expect(res.statusCode, res.body).toBe(200);
    const graded = GradeCardResponse.parse(res.json());
    expect(graded.correct).toBe(false);
    expect(graded.expected).toBe('a');
    expect(graded.xpAwarded).toBe(0);
    expect(await learnerReviews(db, userId)).toHaveLength(1);
  });

  it("puts this pack's due cards first and leaves other packs' cards out", async () => {
    const p = await pack();
    const { token, userId } = await guest();
    const past = new Date(Date.now() - DAY).toISOString();
    const dueCard = await seedReviewCard(db, {
      userId,
      wordSenseId: p.senseIds[1] as string,
      state: 'review',
      dueAt: past,
      reps: 1,
      scheduledDays: 1,
      lastReviewAt: new Date(Date.now() - 2 * DAY).toISOString(),
    });
    const elsewhere = await seedReviewSense(db);
    await seedMcq(db, elsewhere.senseId, 'elsewhere');
    await seedReviewCard(db, {
      userId,
      wordSenseId: elsewhere.senseId,
      state: 'review',
      dueAt: past,
      reps: 1,
      scheduledDays: 1,
    });

    const body = VocabDeckResponse.parse((await deck(p.slug, token)).json());
    expect(body.items.map((i) => i.kind)).toEqual(['review', 'new']);
    const first = body.items[0];
    expect(first?.kind === 'review' && first.card.id).toBe(dueCard);
    expect(body.items[1]?.itemId).toBe(p.mcq[0]);
    expect(body.dueTotal).toBe(1);
    expect(body.newAvailable).toBe(1);
  });

  it("says when this pack's next card falls due once nothing is left to study (P130)", async () => {
    const p = await pack();
    const { token, userId } = await guest();
    const soon = new Date(Date.now() + 2 * DAY).toISOString();
    for (const [i, dueAt] of [soon, new Date(Date.now() + 5 * DAY).toISOString()].entries()) {
      await seedReviewCard(db, {
        userId,
        wordSenseId: p.senseIds[i] as string,
        state: 'review',
        dueAt,
        reps: 1,
        scheduledDays: 2,
      });
    }
    // A card on another pack's word, due sooner, is not this pack's next review.
    const elsewhere = await seedReviewSense(db);
    await seedReviewCard(db, {
      userId,
      wordSenseId: elsewhere.senseId,
      state: 'review',
      dueAt: new Date(Date.now() + DAY).toISOString(),
      reps: 1,
      scheduledDays: 1,
    });

    const body = VocabDeckResponse.parse((await deck(p.slug, token)).json());
    expect(body.items).toEqual([]);
    expect(body.nextDueAt).toBe(soon);
  });

  it('offers and accepts no new word once today’s allowance is spent', async () => {
    const p = await pack();
    const { token, userId } = await guest();
    const now = new Date().toISOString();
    for (let i = 0; i < NEW_PER_DAY; i += 1) {
      const { senseId } = await seedReviewSense(db);
      await seedReviewCard(db, {
        userId,
        wordSenseId: senseId,
        state: 'learning',
        dueAt: new Date(Date.now() + DAY).toISOString(),
        introducedAt: now,
      });
    }
    const body = VocabDeckResponse.parse((await deck(p.slug, token)).json());
    expect(body.items).toEqual([]);
    expect(body.newCardsAllowedToday).toBe(0);
    expect(body.newAvailable).toBe(2);

    const before = await learnerCards(db, userId);
    const res = await gradeNew(
      p.senseIds[0] as string,
      token,
      answer(p.mcq[0] as string),
      randomUUID(),
    );
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'NEW_CARD_LIMIT_REACHED' });
    expect(await learnerCards(db, userId)).toHaveLength(before.length);
  });

  it('grades a sense that already has a card as that card, so it cannot be introduced twice', async () => {
    const p = await pack();
    const { token, userId } = await guest();
    const senseId = p.senseIds[0] as string;
    const itemId = p.mcq[0] as string;
    expect((await gradeNew(senseId, token, answer(itemId), randomUUID())).statusCode).toBe(200);
    const again = await gradeNew(senseId, token, answer(itemId), randomUUID());
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({ code: 'SRS_CARD_NOT_DUE' });
    expect(await learnerCards(db, userId)).toHaveLength(1);
    expect(await learnerReviews(db, userId)).toHaveLength(1);
  });

  it('refuses an item that is not a recognition exercise for this sense', async () => {
    const p = await pack();
    const { token, userId } = await guest();
    const production = await gradeNew(
      p.senseIds[2] as string,
      token,
      answer(p.fillBlank),
      randomUUID(),
    );
    expect(production.statusCode).toBe(422);
    expect(production.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
    const wrongSense = await gradeNew(
      p.senseIds[1] as string,
      token,
      answer(p.mcq[0] as string),
      randomUUID(),
    );
    expect(wrongSense.statusCode).toBe(422);
    expect(await learnerCards(db, userId)).toHaveLength(0);
  });

  it('requires an Idempotency-Key and a uuid sense id', async () => {
    const p = await pack();
    const { token } = await guest();
    const noKey = await gradeNew(p.senseIds[0] as string, token, answer(p.mcq[0] as string));
    expect(noKey.statusCode).toBe(400);
    const badId = await gradeNew('not-a-uuid', token, answer(p.mcq[0] as string), randomUUID());
    expect(badId.statusCode).toBe(422);
  });

  it('404s an unknown pack and 401s without a token', async () => {
    const { token } = await guest();
    const missing = await deck(`no-such-${randomUUID().slice(0, 8)}`, token);
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ code: 'VOCAB_PACK_NOT_FOUND' });
    const anonymous = await app.inject({ method: 'GET', url: '/v1/vocab/packs/x/deck' });
    expect(anonymous.statusCode).toBe(401);
  });
});
