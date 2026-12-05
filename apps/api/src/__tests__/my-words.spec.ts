import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { systemClock } from '@boro/learning-engine';
import {
  AuthResponse,
  CaptureMyWordResponse,
  GradeCardResponse,
  MyWordListResponse,
  MyWordLookupResponse,
  MyWordsDeckResponse,
  Problem,
  RemoveMyWordResponse,
  SyncBatchResponse,
  type OutboxEntry,
} from '@boro/schemas';
import {
  createDb,
  learnerCaptureTexts,
  learnerCards,
  seedMvp,
  seedReviewExercise,
  seedVocabPack,
  setLearnerReviewContext,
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
import { LearnService } from '../modules/learn/learn.service.js';
import { MyWordsController } from '../modules/my-words/my-words.controller.js';
import { MyWordsService } from '../modules/my-words/my-words.service.js';
import { MY_WORDS_SERVICE } from '../modules/my-words/my-words.tokens.js';
import { NotebookService } from '../modules/notebook/notebook.service.js';
import { QuestsService } from '../modules/quests/quests.service.js';
import { GradeService } from '../modules/review/grade.service.js';
import { ReviewController } from '../modules/review/review.controller.js';
import { ReviewService } from '../modules/review/review.service.js';
import { GRADE_SERVICE, REVIEW_SERVICE } from '../modules/review/review.tokens.js';
import { SyncController } from '../modules/sync/sync.controller.js';
import { SyncService } from '../modules/sync/sync.service.js';
import { SYNC_SERVICE } from '../modules/sync/sync.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/**
 * T-046 My Words against a real Postgres: capture (matched and pending), list, remove,
 * lookup and the deck — every endpoint, owner scoping (another learner's capture is a
 * 404), idempotent replay, and `word.capture` through `POST /v1/sync/batch`.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('my-words.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

/** `07 §2.3`: clamp(round(50 / 5), 5, 25) = 10 new cards a day. */
const GOAL_XP = 50;

/** Letters only, so a seeded lemma is something a learner could type. */
const letters = (): string =>
  [...randomUUID().replace(/-/g, '').slice(0, 10)]
    .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
    .join('');

describeDb('T-046 · My Words', () => {
  let db: Database;
  let app: NestFastifyApplication;
  let ip = 0;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 4 });
    await seedMvp(db);
    const clock = systemClock(() => Date.now());
    @Module({
      controllers: [AuthController, MyWordsController, ReviewController, SyncController],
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
        {
          provide: MY_WORDS_SERVICE,
          useFactory: (): MyWordsService => new MyWordsService(db, clock),
        },
        { provide: REVIEW_SERVICE, useFactory: (): ReviewService => new ReviewService(db, clock) },
        { provide: GRADE_SERVICE, useFactory: (): GradeService => new GradeService(db, clock) },
        { provide: MemoryIdempotencyStore, useFactory: () => new MemoryIdempotencyStore() },
        {
          provide: SYNC_SERVICE,
          useFactory: (
            store: MemoryIdempotencyStore,
            myWords: MyWordsService,
            grader: GradeService,
            auth: AuthService,
          ): SyncService =>
            new SyncService(
              db,
              store,
              new LearnService(db, clock),
              grader,
              new QuestsService(db, clock),
              new NotebookService(db, clock),
              myWords,
              auth,
              clock,
            ),
          inject: [MemoryIdempotencyStore, MY_WORDS_SERVICE, GRADE_SERVICE, AUTH_SERVICE],
        },
        AuthGuard,
        OptionalAuthGuard,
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
      remoteAddress: `10.46.${(ip >> 8) & 255}.${ip & 255}`,
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    expect(g.statusCode, g.body).toBe(200);
    const body = AuthResponse.parse(g.json());
    await setLearnerReviewContext(db, body.user.id, { dailyGoalXp: GOAL_XP });
    return { token: body.tokens.accessToken, userId: body.user.id };
  }

  /** Two live words of ours; the first has a recognition item, the second none. */
  async function ourWords(): Promise<{
    lemmas: string[];
    wordIds: string[];
    senseIds: string[];
    mcq: string;
  }> {
    const tag = letters();
    const lemmas = [`${tag}a`, `${tag}b`];
    const seeded = await seedVocabPack(db, {
      slug: `mw-${tag}`,
      packType: 'frequency',
      words: lemmas.map((lemma, i) => ({ lemma, ordinal: i + 1, withMnemonic: i === 0 })),
    });
    const senseId = seeded.senseIds[0] as string;
    const mcq = randomUUID();
    await seedReviewExercise(db, {
      id: mcq,
      type: 'mcq_text',
      senseId,
      payload: {
        skillKey: 'vocabulary',
        prompt: { bn: 'মানে কী?', en: 'What does it mean?' },
        options: [
          { id: 'a', text: 'right' },
          { id: 'b', text: 'wrong' },
          { id: 'c', text: 'other' },
        ],
      },
      answerKey: { exerciseId: mcq, type: 'mcq_text', correct: 'a', alternates: [] },
    });
    return { lemmas, wordIds: [...seeded.wordIds], senseIds: [...seeded.senseIds], mcq };
  }

  const auth = (token: string, key?: string) => ({
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
    ...(key === undefined ? {} : { 'idempotency-key': key }),
  });

  const capture = (token: string, body: object, id = randomUUID(), key = randomUUID()) =>
    app.inject({
      method: 'PUT',
      url: `/v1/my-words/${id}`,
      headers: auth(token, key),
      payload: body,
    });

  const list = (token: string, query = '') =>
    app.inject({ method: 'GET', url: `/v1/my-words${query}`, headers: auth(token) });

  const remove = (token: string, id: string, key = randomUUID()) =>
    app.inject({
      method: 'DELETE',
      url: `/v1/my-words/${id}`,
      headers: { authorization: `Bearer ${token}`, 'idempotency-key': key },
    });

  it('matches a known word (fast path), with our content', async () => {
    const w = await ourWords();
    const { token } = await guest();
    const res = await capture(token, {
      text: `  ${w.lemmas[0]!.toUpperCase()}. `,
      source: 'typed',
    });
    expect(res.statusCode, res.body).toBe(200);
    const body = CaptureMyWordResponse.parse(res.json());
    expect(body.created).toBe(true);
    expect(body.myWord).toMatchObject({ text: w.lemmas[0], source: 'typed', state: 'ready' });
    expect(body.myWord.word).toMatchObject({
      wordId: w.wordIds[0],
      senseId: w.senseIds[0],
      glossBn: `${w.lemmas[0]}-bn`,
      status: 'new',
    });

    // A plural of the same word under a new id: the first capture back, nothing new.
    const again = await capture(token, { text: `${w.lemmas[0]}s`, source: 'paste' });
    expect(again.statusCode, again.body).toBe(200);
    const repeat = CaptureMyWordResponse.parse(again.json());
    expect(repeat.created).toBe(false);
    expect(repeat.myWord.id).toBe(body.myWord.id);
  });

  it('stores a word we do not have as pending, with no content and no AI call', async () => {
    const { token } = await guest();
    const text = `${letters()}zz`;
    const res = await capture(token, { text, source: 'typed', contextSentence: `I saw ${text}.` });
    expect(res.statusCode, res.body).toBe(200);
    const body = CaptureMyWordResponse.parse(res.json());
    expect(body.myWord).toMatchObject({ text, state: 'pending', word: null });
  });

  it('never stores the sentence a word was met in, online or replayed (AQ39)', async () => {
    const w = await ourWords();
    const { token, userId } = await guest();
    const pendingText = `${letters()}zz`;
    const pending = await capture(token, {
      text: pendingText,
      source: 'paste',
      contextSentence: `A private message mentioning ${pendingText}.`,
    });
    expect(pending.statusCode, pending.body).toBe(200);
    const matched = await capture(token, {
      text: w.lemmas[0],
      source: 'typed',
      contextSentence: `Another private line with ${w.lemmas[0]}.`,
    });
    expect(matched.statusCode, matched.body).toBe(200);
    // An old client's queued `word.capture` with a sentence: accepted, sentence dropped.
    const replayedId = randomUUID();
    const replayedText = `${letters()}qq`;
    const synced = await app.inject({
      method: 'POST',
      url: '/v1/sync/batch',
      headers: auth(token),
      payload: {
        entries: [
          {
            key: randomUUID(),
            operation: 'word.capture',
            clientTs: new Date(Date.now() - 60_000).toISOString(),
            tzOffsetMinutes: 360,
            deviceInstallId: randomUUID(),
            payload: {
              captureId: replayedId,
              body: { text: replayedText, source: 'paste', contextSentence: 'Sent offline.' },
            },
          },
        ],
      },
    });
    expect(synced.statusCode, synced.body).toBe(200);
    expect(SyncBatchResponse.parse(synced.json()).results[0]?.status).toBe('applied');

    const stored = await learnerCaptureTexts(db, userId);
    expect(stored).toHaveLength(3);
    expect(stored.map((r) => r.contextSentence)).toEqual([null, null, null]);
    expect(stored.map((r) => r.rawInput).sort()).toEqual(
      [pendingText, w.lemmas[0], replayedText].sort(),
    );
  });

  it("deletes a removed capture's text, pending or matched (AQ39, P122)", async () => {
    const w = await ourWords();
    const { token, userId } = await guest();
    const pendingId = randomUUID();
    const matchedId = randomUUID();
    const pendingText = `${letters()}zz`;
    expect(
      (await capture(token, { text: pendingText, source: 'typed' }, pendingId)).statusCode,
    ).toBe(200);
    expect(
      (await capture(token, { text: w.lemmas[0], source: 'typed' }, matchedId)).statusCode,
    ).toBe(200);

    expect((await remove(token, pendingId)).statusCode).toBe(200);
    expect((await remove(token, matchedId)).statusCode).toBe(200);
    // No row, so no text: nothing for the content signal or anyone else to read.
    expect(await learnerCaptureTexts(db, userId)).toEqual([]);
  });

  it('refuses text that is not one English word or phrase', async () => {
    const { token } = await guest();
    for (const text of ['বাজার', 'one two three four five', '...']) {
      const res = await capture(token, { text, source: 'typed' });
      expect(res.statusCode, res.body).toBe(422);
      expect(Problem.parse(res.json()).code).toBe('MY_WORD_INVALID');
    }
  });

  it('requires an idempotency key and replays a repeated one', async () => {
    const { token } = await guest();
    const id = randomUUID();
    const missing = await app.inject({
      method: 'PUT',
      url: `/v1/my-words/${id}`,
      headers: auth(token),
      payload: { text: 'zarf', source: 'typed' },
    });
    expect(Problem.parse(missing.json()).code).toBe('IDEMPOTENCY_KEY_REQUIRED');

    const key = randomUUID();
    const first = await capture(token, { text: 'zarf', source: 'typed' }, id, key);
    const second = await capture(token, { text: 'zarf', source: 'typed' }, id, key);
    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual(first.json());
    const other = await capture(token, { text: 'zarfs', source: 'typed' }, id, key);
    expect(Problem.parse(other.json()).code).toBe('IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY');
  });

  it("scopes every capture to its learner: another's is a 404, its id unusable", async () => {
    const owner = await guest();
    const other = await guest();
    const id = randomUUID();
    expect((await capture(owner.token, { text: 'qoph', source: 'typed' }, id)).statusCode).toBe(
      200,
    );

    const theirs = await capture(other.token, { text: 'qoph', source: 'typed' }, id);
    expect(theirs.statusCode).toBe(422);
    expect(Problem.parse(theirs.json()).code).toBe('VALIDATION_FAILED');

    const gone = await remove(other.token, id);
    expect(gone.statusCode).toBe(404);
    expect(Problem.parse(gone.json()).code).toBe('MY_WORD_NOT_FOUND');

    const otherList = MyWordListResponse.parse((await list(other.token)).json());
    expect(otherList.data).toEqual([]);
  });

  it('lists newest first with a cursor, and removes a word but keeps its card', async () => {
    const w = await ourWords();
    const { token, userId } = await guest();
    const ids: string[] = [];
    for (const text of ['alpha', w.lemmas[0]!, 'gamma']) {
      const res = await capture(token, { text, source: 'typed' });
      ids.push(CaptureMyWordResponse.parse(res.json()).myWord.id);
    }

    const page1 = MyWordListResponse.parse((await list(token, '?limit=2')).json());
    expect(page1.data.map((d) => d.text)).toEqual(['gamma', w.lemmas[0]]);
    expect(page1.nextCursor).not.toBeNull();
    const page2 = MyWordListResponse.parse(
      (await list(token, `?limit=2&cursor=${page1.nextCursor}`)).json(),
    );
    expect(page2.data.map((d) => d.text)).toEqual(['alpha']);
    expect(page2.nextCursor).toBeNull();
    expect((await list(token, '?cursor=bad')).statusCode).toBe(422);

    // Study it once so it has a card, then remove it from My Words.
    const graded = await app.inject({
      method: 'POST',
      url: `/v1/review/senses/${w.senseIds[0]}/grade`,
      headers: auth(token, randomUUID()),
      payload: {
        itemId: w.mcq,
        answer: { kind: 'option', optionId: 'a' },
        elapsedMs: 2000,
        attemptNo: 1,
        usedHint: false,
        usedExplain: false,
        clientTs: new Date().toISOString(),
        tzOffsetMinutes: 360,
      },
    });
    expect(graded.statusCode, graded.body).toBe(200);
    GradeCardResponse.parse(graded.json());

    const res = await remove(token, ids[1]!);
    expect(res.statusCode, res.body).toBe(200);
    expect(RemoveMyWordResponse.parse(res.json())).toEqual({ id: ids[1], removed: true });
    expect((await remove(token, ids[1]!)).statusCode).toBe(404);

    const after = MyWordListResponse.parse((await list(token)).json());
    expect(after.data.map((d) => d.text)).toEqual(['gamma', 'alpha']);
    expect(await learnerCards(db, userId)).toHaveLength(1);
  });

  it('looks up a passage: our gloss where we have one, and what is already known', async () => {
    const w = await ourWords();
    const { token } = await guest();
    await capture(token, { text: w.lemmas[1]!, source: 'typed' });

    const text = `The ${w.lemmas[0]}s and the ${w.lemmas[1]} — ঠিক আছে.`;
    const res = await app.inject({
      method: 'POST',
      url: '/v1/my-words/lookup',
      headers: auth(token),
      payload: { text },
    });
    expect(res.statusCode, res.body).toBe(200);
    const body = MyWordLookupResponse.parse(res.json());
    expect(body.data.map((t) => t.text)).toEqual(['the', `${w.lemmas[0]}s`, 'and', w.lemmas[1]]);
    const plural = body.data[1];
    expect(plural?.word?.wordId).toBe(w.wordIds[0]);
    expect(plural?.word?.glossBn).toBe(`${w.lemmas[0]}-bn`);
    expect(plural?.known).toBe(false);
    expect(body.data[3]?.known).toBe(true);
  });

  it('serves captured words as a deck; the first answer creates the card (I3)', async () => {
    const w = await ourWords();
    const { token, userId } = await guest();
    for (const lemma of w.lemmas) await capture(token, { text: lemma, source: 'typed' });

    const deckRes = await app.inject({
      method: 'GET',
      url: '/v1/my-words/deck',
      headers: auth(token),
    });
    expect(deckRes.statusCode, deckRes.body).toBe(200);
    const deck = MyWordsDeckResponse.parse(deckRes.json());
    // The second word has no recognition item, so it is not offered (P114).
    expect(deck.items.map((i) => (i.kind === 'new' ? i.word.wordId : i.card.id))).toEqual([
      w.wordIds[0],
    ]);
    expect(deck.newAvailable).toBe(1);
    expect(deckRes.body).not.toContain('answerKey');

    const graded = await app.inject({
      method: 'POST',
      url: `/v1/review/senses/${w.senseIds[0]}/grade`,
      headers: auth(token, randomUUID()),
      payload: {
        itemId: deck.items[0]!.itemId,
        answer: { kind: 'option', optionId: 'a' },
        elapsedMs: 2000,
        attemptNo: 1,
        usedHint: false,
        usedExplain: false,
        clientTs: new Date().toISOString(),
        tzOffsetMinutes: 360,
      },
    });
    expect(graded.statusCode, graded.body).toBe(200);
    expect(await learnerCards(db, userId)).toHaveLength(1);

    const next = MyWordsDeckResponse.parse(
      (await app.inject({ method: 'GET', url: '/v1/my-words/deck', headers: auth(token) })).json(),
    );
    expect(next.items).toEqual([]);
    // Nothing to practise now, so the deck says when the new card comes back (P130).
    expect(next.nextDueAt).not.toBeNull();
    expect(Date.parse(next.nextDueAt as string)).toBeGreaterThan(Date.now() - 1000);
    const listed = MyWordListResponse.parse((await list(token)).json());
    expect(listed.data.find((d) => d.word?.wordId === w.wordIds[0])?.word?.status).toBe('learning');
  });

  it('replays an offline capture through the sync batch, once', async () => {
    const w = await ourWords();
    const { token } = await guest();
    const captureId = randomUUID();
    const entry: OutboxEntry = {
      key: randomUUID(),
      operation: 'word.capture',
      clientTs: new Date(Date.now() - 60_000).toISOString(),
      tzOffsetMinutes: 360,
      deviceInstallId: randomUUID(),
      payload: { captureId, body: { text: w.lemmas[0], source: 'typed' } },
    };
    const send = async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/sync/batch',
        headers: auth(token),
        payload: { entries: [entry] },
      });
      expect(res.statusCode, res.body).toBe(200);
      return SyncBatchResponse.parse(res.json());
    };

    const first = await send();
    expect(first.results[0]).toMatchObject({ key: entry.key, status: 'applied' });
    const second = await send();
    expect(second.results[0]).toMatchObject({ key: entry.key, status: 'replayed' });

    const listed = MyWordListResponse.parse((await list(token)).json());
    expect(listed.data.map((d) => [d.id, d.state])).toEqual([[captureId, 'ready']]);
  });
});
