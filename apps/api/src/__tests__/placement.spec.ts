import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { C, systemClock } from '@boro/learning-engine';
import { AuthResponse, PlacementAnswerResponse, PlacementStartResponse } from '@boro/schemas';
import {
  createDb,
  findLearnerLevel,
  retirePlacementExams,
  seedMvp,
  seedPlacementExam,
  seedShowcasePlacement,
  showcasePlacementPlan,
  type Database,
} from '@boro/db';
import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { AuthController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { PlacementController } from '../modules/assess/placement.controller.js';
import { PlacementService } from '../modules/assess/placement.service.js';
import { PLACEMENT_SERVICE } from '../modules/assess/placement.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/** T-022 · placement (`20 §6.2`, AQ19) against a real Postgres. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('placement.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

const DAY_MS = 86_400_000;

describeDb('T-022 · placement', () => {
  let db: Database;
  let app: NestFastifyApplication;
  // The placement service's clock; tests move it to cross the retake and expiry lines.
  let nowMs = Date.now();

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
    @Module({
      controllers: [AuthController, PlacementController],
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
          provide: PLACEMENT_SERVICE,
          useFactory: (): PlacementService =>
            new PlacementService(
              db,
              systemClock(() => nowMs),
            ),
        },
        AuthGuard,
        OptionalAuthGuard,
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

  let exerciseIds: string[] = [];
  beforeEach(async () => {
    nowMs = Date.now();
    await retirePlacementExams(db);
    ({ exerciseIds } = await seedPlacementExam(db, { itemCount: 15 }));
  });

  let ip = 0;
  async function guest(): Promise<{ token: string; userId: string }> {
    ip += 1;
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: `10.22.${Math.floor(ip / 250)}.${ip % 250}`,
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    const body = AuthResponse.parse(res.json());
    return { token: body.tokens.accessToken, userId: body.user.id };
  }
  const start = (token?: string) =>
    app.inject({
      method: 'POST',
      url: '/v1/assess/placement',
      headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
    });
  const answer = (token: string, attemptId: string, itemId: string, optionId: 'a' | 'b') =>
    app.inject({
      method: 'POST',
      url: `/v1/assess/placement/${attemptId}/answers`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: { itemId, answer: { kind: 'option', optionId }, elapsedMs: 1500 },
    });
  /** Answers the form in order; `right[i]` decides item i. Returns every response. */
  async function take(token: string, rights: readonly boolean[]) {
    const s = PlacementStartResponse.parse((await start(token)).json());
    const out: PlacementAnswerResponse[] = [];
    for (const [i, right] of rights.entries()) {
      const item = s.items[i];
      if (item === undefined) break;
      const res = await answer(token, s.attemptId, item.itemId, right ? 'a' : 'b');
      expect(res.statusCode, res.body).toBe(200);
      out.push(PlacementAnswerResponse.parse(res.json()));
    }
    return { attemptId: s.attemptId, items: s.items, responses: out };
  }

  it('is 401 without a token', async () => {
    expect((await start()).statusCode).toBe(401);
  });

  it('says PLACEMENT_UNAVAILABLE when no placement form is live', async () => {
    await retirePlacementExams(db);
    const { token } = await guest();
    const res = await start(token);
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'PLACEMENT_UNAVAILABLE' });
  });

  it('serves the form in authoring order, without answer keys, and resumes it', async () => {
    const { token } = await guest();
    const first = await start(token);
    expect(first.statusCode, first.body).toBe(200);
    const s = PlacementStartResponse.parse(first.json());
    expect(s.items.map((i) => i.itemId)).toEqual(exerciseIds);
    expect(s.items.map((i) => i.ordinal)).toEqual(exerciseIds.map((_, i) => i + 1));
    expect(s.answeredOrdinals).toEqual([]);
    expect(first.body).not.toContain('"correct"');
    expect(first.body).not.toContain('answerKey');

    const firstItem = s.items[0];
    if (firstItem === undefined) throw new Error('empty form');
    await answer(token, s.attemptId, firstItem.itemId, 'a');
    const again = PlacementStartResponse.parse((await start(token)).json());
    expect(again.attemptId).toBe(s.attemptId);
    expect(again.answeredOrdinals).toEqual([1]);
  });

  it('a perfect run places Beginner 5 at the honest ceiling, and sets the level', async () => {
    const { token, userId } = await guest();
    const run = await take(token, Array<boolean>(15).fill(true));
    expect(run.responses.slice(0, 14).every((r) => !r.done && r.result === null)).toBe(true);
    expect(run.responses[14]).toMatchObject({
      done: true,
      result: { band: 'beginner', subLevel: 5, score: 15, hitCeiling: true, stoppedEarly: false },
    });
    expect(await findLearnerLevel(db, userId)).toMatchObject({ band: 'beginner', subLevel: 5 });
  });

  it('stops after three wrong in a row', async () => {
    const { token, userId } = await guest();
    const run = await take(token, [true, false, false, false]);
    expect(run.responses.map((r) => r.done)).toEqual([false, false, false, true]);
    expect(run.responses[3]?.result).toMatchObject({
      subLevel: 1,
      score: 1,
      itemsAnswered: 4,
      stoppedEarly: true,
    });
    expect(await findLearnerLevel(db, userId)).toMatchObject({ band: 'beginner', subLevel: 1 });

    // Any further answer is a replay of a finished test: same result, nothing changes.
    const fifth = run.items[4];
    if (fifth === undefined) throw new Error('short form');
    const late = await answer(token, run.attemptId, fifth.itemId, 'a');
    expect(late.statusCode).toBe(200);
    expect(PlacementAnswerResponse.parse(late.json())).toEqual(run.responses[3]);
  });

  it('refuses an item out of order or not in the form, and replays an answered one', async () => {
    const { token } = await guest();
    const s = PlacementStartResponse.parse((await start(token)).json());
    const [one, two] = s.items;
    if (one === undefined || two === undefined) throw new Error('short form');

    const skip = await answer(token, s.attemptId, two.itemId, 'a');
    expect(skip.statusCode).toBe(422);
    const stranger = await answer(token, s.attemptId, randomUUID(), 'a');
    expect(stranger.statusCode).toBe(422);

    expect((await answer(token, s.attemptId, one.itemId, 'b')).statusCode).toBe(200);
    // The retry carries the RIGHT answer; the first, recorded answer stands.
    const retry = await answer(token, s.attemptId, one.itemId, 'a');
    expect(PlacementAnswerResponse.parse(retry.json())).toEqual({ done: false, result: null });
    const done = await take(token, []);
    expect(done.attemptId).toBe(s.attemptId);
  });

  it('keeps an attempt private to its learner', async () => {
    const a = await guest();
    const b = await guest();
    const s = PlacementStartResponse.parse((await start(a.token)).json());
    const item = s.items[0];
    if (item === undefined) throw new Error('empty form');
    const res = await answer(b.token, s.attemptId, item.itemId, 'a');
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'PLACEMENT_NOT_STARTED' });
  });

  it('allows a retake only after 30 days, and never lowers the level (I4)', async () => {
    const { token, userId } = await guest();
    await take(token, Array<boolean>(15).fill(true));

    nowMs += 29 * DAY_MS;
    const tooSoon = await start(token);
    expect(tooSoon.statusCode).toBe(409);
    expect(tooSoon.json()).toMatchObject({ code: 'PLACEMENT_ALREADY_COMPLETE' });

    nowMs += 2 * DAY_MS;
    const retake = await take(token, [false, false, false]);
    expect(retake.responses[2]?.result).toMatchObject({ subLevel: 1, stoppedEarly: true });
    expect(await findLearnerLevel(db, userId)).toMatchObject({ band: 'beginner', subLevel: 5 });
  });

  // The development form (`seed/showcasePlacement.ts`): with no live form the app skips
  // placement, which is what a phone on the showcase database did (2026-12-05).
  it('runs the showcase form to a result: every authored answer, a tapped chip included, is right', async () => {
    await retirePlacementExams(db);
    try {
      await seedShowcasePlacement(db);
      const plan = showcasePlacementPlan();
      const { token, userId } = await guest();
      const s = PlacementStartResponse.parse((await start(token)).json());
      expect(s.items.map((i) => i.itemId)).toEqual(plan.map((p) => p.id));
      const responses: PlacementAnswerResponse[] = [];
      for (const item of s.items) {
        const authored = plan.find((p) => p.id === item.itemId);
        const res = await app.inject({
          method: 'POST',
          url: `/v1/assess/placement/${s.attemptId}/answers`,
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          payload: { itemId: item.itemId, answer: authored?.answer, elapsedMs: 1500 },
        });
        expect(res.statusCode, `${item.exercise.type}: ${res.body}`).toBe(200);
        responses.push(PlacementAnswerResponse.parse(res.json()));
      }
      expect(responses.at(-1)).toMatchObject({
        done: true,
        result: { subLevel: 5, score: 15, hitCeiling: true, stoppedEarly: false },
      });
      expect(await findLearnerLevel(db, userId)).toMatchObject({ band: 'beginner', subLevel: 5 });
    } finally {
      // Leave no live showcase form behind for the next case's own fixture.
      await retirePlacementExams(db);
    }
  });

  it('expires an unfinished attempt after a day and starts a fresh one', async () => {
    const { token } = await guest();
    const s = PlacementStartResponse.parse((await start(token)).json());
    const item = s.items[0];
    if (item === undefined) throw new Error('empty form');

    nowMs += C.ability.placementAttemptTtlMs + 1;
    const stale = await answer(token, s.attemptId, item.itemId, 'a');
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ code: 'PLACEMENT_NOT_STARTED' });
    const fresh = PlacementStartResponse.parse((await start(token)).json());
    expect(fresh.attemptId).not.toBe(s.attemptId);
    expect(fresh.answeredOrdinals).toEqual([]);
  });
});
