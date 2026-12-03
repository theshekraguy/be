import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import fc from 'fast-check';
import { systemClock } from '@boro/learning-engine';
import {
  AuthResponse,
  CreateSessionResponse,
  SyncBatchResponse,
  type OutboxEntry,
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
import { QuestsService } from '../modules/quests/quests.service.js';
import { GradeService } from '../modules/review/grade.service.js';
import { SyncController } from '../modules/sync/sync.controller.js';
import { SyncService } from '../modules/sync/sync.service.js';
import { SYNC_SERVICE } from '../modules/sync/sync.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/**
 * T-032a against a real Postgres: `POST /v1/sync/batch` (`05 §8.2`, AQ31). The
 * outbox's entries run through the online services under the online idempotency
 * scope, so a replay — of a batch, or of something already sent online — can never
 * award twice (`11 §8.2`).
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('sync.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

const TZ = 360;
let TOKEN = '';
let LEARNER = '';
let ipCounter = 0;
const freshIp = (): string => {
  ipCounter += 1;
  return `10.9.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
};

async function buildApp(db: Database): Promise<NestFastifyApplication> {
  const clock = systemClock(() => Date.now());
  @Module({
    controllers: [AuthController, LearnController, SyncController],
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
      { provide: LEARN_SERVICE, useFactory: (): LearnService => new LearnService(db, clock) },
      { provide: MemoryIdempotencyStore, useFactory: () => new MemoryIdempotencyStore() },
      {
        provide: SYNC_SERVICE,
        useFactory: (
          store: MemoryIdempotencyStore,
          learn: LearnService,
          auth: AuthService,
        ): SyncService =>
          new SyncService(
            db,
            store,
            learn,
            new GradeService(db, clock),
            new QuestsService(db, clock),
            auth,
            clock,
          ),
        inject: [MemoryIdempotencyStore, LEARN_SERVICE, AUTH_SERVICE],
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

/** `ms` before now, so the server's "never in the future" cap leaves it alone. */
const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();

const answerBody = (clientTs: string) => ({
  itemId: SEED_IDS.completableExercise,
  answer: { kind: 'option', optionId: 'a' },
  elapsedMs: 2400,
  attemptNo: 1,
  usedHint: false,
  usedExplain: false,
  clientTs,
  tzOffsetMinutes: TZ,
});

const completeBody = (clientCompletedAt: string) => ({
  clientCompletedAt,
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
});

const entry = (
  operation: OutboxEntry['operation'],
  clientTs: string,
  payload: unknown,
  key: string = randomUUID(),
): OutboxEntry => ({
  key,
  operation,
  clientTs,
  tzOffsetMinutes: TZ,
  deviceInstallId: '00000000-0000-4000-8000-0000000000aa',
  payload,
});

describeDb('T-032a · POST /v1/sync/batch', () => {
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

  /** A session the server created; its answer and completion then go offline. */
  async function openSession(): Promise<string> {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/learn/lesson-sessions',
      headers: headers(randomUUID()),
      payload: {
        lessonId: SEED_IDS.completableLesson,
        mode: 'normal',
        clientStartedAt: ago(120_000),
        tzOffsetMinutes: TZ,
      },
    });
    expect(res.statusCode, res.body).toBe(201);
    return CreateSessionResponse.parse(res.json()).sessionId;
  }

  /** An offline lesson's answer and completion, LISTED completion first. */
  async function offlineLesson(): Promise<OutboxEntry[]> {
    const sessionId = await openSession();
    return [
      entry('session.complete', ago(30_000), { sessionId, body: completeBody(ago(30_000)) }),
      entry('session.answer', ago(60_000), { sessionId, body: answerBody(ago(60_000)) }),
    ];
  }

  const sync = async (entries: readonly OutboxEntry[]): Promise<SyncBatchResponse> => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/sync/batch',
      headers: headers(),
      payload: { entries },
    });
    expect(res.statusCode, res.body).toBe(200);
    return SyncBatchResponse.parse(res.json());
  };

  const xp = async (): Promise<number> => (await learnerRewardTotals(db, LEARNER)).xpEvents;

  it('requires a learner', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/sync/batch',
      headers: { 'content-type': 'application/json' },
      payload: { entries: [] },
    });
    expect(res.statusCode).toBe(401);
  });

  it('replays an offline lesson in the order it happened, and reports the server totals', async () => {
    const entries = await offlineLesson();
    const res = await sync(entries);

    // The answer was listed second but happened first; the completion needs it.
    expect(res.results.map((r) => [r.key, r.status])).toEqual([
      [entries[1]?.key, 'applied'],
      [entries[0]?.key, 'applied'],
    ]);
    const earned = await xp();
    expect(earned).toBeGreaterThan(0);
    expect(res.authoritative.xpTotal).toBe(earned);
    expect(res.authoritative.streakLength).toBe(1);
  });

  it('replays a whole batch sent again, and awards nothing twice', async () => {
    const entries = await offlineLesson();
    const first = await sync(entries);
    const earned = await xp();

    const again = await sync(entries);
    expect(again.results.map((r) => r.status)).toEqual(['replayed', 'replayed']);
    // The stored response, not a recomputed one.
    expect(again.results.map((r) => (r.status === 'rejected' ? null : r.result))).toEqual(
      first.results.map((r) => (r.status === 'rejected' ? null : r.result)),
    );
    expect(await xp()).toBe(earned);
  });

  it('replays an entry that already landed online under the same key', async () => {
    const sessionId = await openSession();
    const key = randomUUID();
    const body = answerBody(ago(60_000));
    const online = await app.inject({
      method: 'POST',
      url: `/v1/learn/lesson-sessions/${sessionId}/answers`,
      headers: headers(key),
      payload: body,
    });
    expect(online.statusCode, online.body).toBe(201);
    const before = await xp();

    const res = await sync([entry('session.answer', body.clientTs, { sessionId, body }, key)]);
    expect(res.results[0]).toEqual({ key, status: 'replayed', result: online.json() });
    expect(await xp()).toBe(before);
  });

  it('refuses a key reused with a different body', async () => {
    const sessionId = await openSession();
    const key = randomUUID();
    await sync([
      entry('session.answer', ago(60_000), { sessionId, body: answerBody(ago(60_000)) }, key),
    ]);
    const res = await sync([
      entry('session.answer', ago(50_000), { sessionId, body: answerBody(ago(50_000)) }, key),
    ]);
    expect(res.results[0]).toEqual({
      key,
      status: 'rejected',
      code: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY',
    });
  });

  it('rejects, with a code, what it cannot replay — and carries on with the rest', async () => {
    const [complete, answer] = await offlineLesson();
    const unsupported = entry('session.create', ago(90_000), {
      lessonId: SEED_IDS.completableLesson,
    });
    const malformed = entry('review.grade', ago(80_000), { cardId: 'not-a-uuid', body: {} });
    const unknown = entry('session.complete', ago(70_000), {
      sessionId: randomUUID(),
      body: completeBody(ago(70_000)),
    });

    const res = await sync([complete!, answer!, unsupported, malformed, unknown]);
    expect(res.results).toEqual([
      { key: unsupported.key, status: 'rejected', code: 'SYNC_OPERATION_UNSUPPORTED' },
      { key: malformed.key, status: 'rejected', code: 'VALIDATION_FAILED' },
      { key: unknown.key, status: 'rejected', code: 'SESSION_NOT_FOUND' },
      expect.objectContaining({ key: answer!.key, status: 'applied' }),
      expect.objectContaining({ key: complete!.key, status: 'applied' }),
    ]);
  });

  /**
   * `11 §8.2`: XP is idempotent under replay. The device sends a prefix of its outbox
   * in `clientTs` order, and a lost response makes it send again; whatever the cuts,
   * resends and order within a batch, the learner ends with what one clean pass earns.
   */
  it('property: any resend and split of an offline lesson earns exactly once', async () => {
    const reference = await offlineLesson();
    await sync(reference);
    const once = await xp();
    expect(once).toBeGreaterThan(0);

    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.record({ upto: fc.integer({ min: 1, max: 2 }), reverse: fc.boolean() }), {
          minLength: 1,
          maxLength: 4,
        }),
        async (sends) => {
          const res = await app.inject({
            method: 'POST',
            url: '/v1/auth/guest',
            remoteAddress: freshIp(),
            headers: { 'content-type': 'application/json' },
            payload: { deviceInstallId: randomUUID() },
          });
          const auth = AuthResponse.parse(res.json());
          LEARNER = auth.user.id;
          TOKEN = auth.tokens.accessToken;

          const [complete, answer] = await offlineLesson();
          const outbox = [answer!, complete!]; // the device's clientTs order
          for (const { upto, reverse } of sends) {
            const batch = outbox.slice(0, upto);
            await sync(reverse ? batch.reverse() : batch);
          }
          await sync(outbox); // whatever is still pending
          expect(await xp()).toBe(once);
        },
      ),
      { numRuns: 6 },
    );
  }, 120_000);
});
