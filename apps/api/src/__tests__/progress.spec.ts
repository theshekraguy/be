import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { fixedClock } from '@boro/learning-engine';
import { AuthResponse, ProgressResponse } from '@boro/schemas';
import { createDb, seedMvp, seedStreak, type Database } from '@boro/db';
import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { AuthController, MeController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/** T-036 · `GET /v1/me/progress` — the learner's day for the home screen (P55), real Postgres. */
// 2026-11-19 06:00 UTC = 12:00 in Dhaka (+360).
const NOW = Date.UTC(2026, 10, 19, 6, 0);
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('progress.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

describeDb('T-036 · GET /v1/me/progress', () => {
  let db: Database;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
    @Module({
      controllers: [AuthController, MeController],
      providers: [
        {
          provide: AUTH_SERVICE,
          useFactory: (): AuthService =>
            new AuthService(
              db,
              fixedClock(NOW),
              createTokenIssuer({ privateKeyPem: TEST_PRIVATE_KEY_PEM, accessTtlSeconds: 900 }),
              null,
              { refreshTtlSeconds: 90 * 24 * 3600 },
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

  let ip = 0;
  async function guest(): Promise<{ token: string; userId: string }> {
    ip += 1;
    const g = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: `10.5.0.${ip}`,
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    const body = AuthResponse.parse(g.json());
    return { token: body.tokens.accessToken, userId: body.user.id };
  }
  const get = (url: string, token?: string) =>
    app.inject({
      method: 'GET',
      url,
      headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
    });

  it('returns a new learner a zero day, no streak and a next lesson', async () => {
    const { token } = await guest();
    const res = await get('/v1/me/progress?tzOffsetMinutes=360', token);
    expect(res.statusCode, res.body).toBe(200);
    const p = ProgressResponse.parse(res.json());
    expect(p.date).toBe('2026-11-19');
    expect(p.today).toMatchObject({ xp: 0, goalMet: false, lessons: 0, reviews: 0 });
    expect(p.today.goalXp).toBeGreaterThan(0);
    expect(p.streak).toMatchObject({ currentLength: 0, longestLength: 0, extendedToday: false });
    expect(p).toMatchObject({ pearls: 0, totalXp: 0, dueReviews: 0 });
    expect(p.nextLessonId).not.toBeNull();
  });

  it('shows a streak as of today: kept from yesterday, 0 after a week away, longest untouched', async () => {
    const kept = await guest();
    await seedStreak(db, kept.userId, {
      currentLength: 4,
      longestLength: 4,
      lastActiveDate: '2026-11-18',
    });
    const k = ProgressResponse.parse(
      (await get('/v1/me/progress?tzOffsetMinutes=360', kept.token)).json(),
    );
    expect(k.streak).toMatchObject({ currentLength: 4, extendedToday: false });

    const away = await guest();
    await seedStreak(db, away.userId, {
      currentLength: 7,
      longestLength: 9,
      lastActiveDate: '2026-11-12',
    });
    const a = ProgressResponse.parse(
      (await get('/v1/me/progress?tzOffsetMinutes=360', away.token)).json(),
    );
    expect(a.streak).toMatchObject({
      currentLength: 0,
      longestLength: 9,
      lastActiveDate: '2026-11-12',
    });
  });

  it('uses the offset for the local day', async () => {
    const { token } = await guest();
    // 06:00 UTC is still 18 Nov at UTC-7.
    const p = ProgressResponse.parse(
      (await get('/v1/me/progress?tzOffsetMinutes=-420', token)).json(),
    );
    expect(p.date).toBe('2026-11-18');
  });

  it('is 422 without an offset and 401 without a token', async () => {
    const { token } = await guest();
    expect((await get('/v1/me/progress', token)).statusCode).toBe(422);
    expect((await get('/v1/me/progress?tzOffsetMinutes=360')).statusCode).toBe(401);
  });
});
