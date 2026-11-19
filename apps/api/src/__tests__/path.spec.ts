import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { systemClock } from '@boro/learning-engine';
import { AuthResponse, PathResponse, ProgressResponse } from '@boro/schemas';
import {
  SEED_IDS,
  createDb,
  seedLessonCompleted,
  seedMvp,
  seedTitle,
  type Database,
} from '@boro/db';
import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { AuthController, MeController } from '../modules/auth/auth.controller.js';
import { PathController } from '../modules/path/path.controller.js';
import { PathService } from '../modules/path/path.service.js';
import { PATH_SERVICE } from '../modules/path/path.tokens.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/** `GET /v1/learn/path` — the unit map (`03 PA-1`, AQ15, P60), against a real Postgres. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('path.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

describeDb('GET /v1/learn/path', () => {
  let db: Database;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
    @Module({
      controllers: [AuthController, MeController, PathController],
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
        { provide: PATH_SERVICE, useFactory: (): PathService => new PathService(db) },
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

  const path = async (token: string) => {
    const res = await get('/v1/learn/path', token);
    expect(res.statusCode, res.body).toBe(200);
    return PathResponse.parse(res.json());
  };
  const next = async (token: string) =>
    ProgressResponse.parse((await get('/v1/me/progress?tzOffsetMinutes=360', token)).json())
      .nextLessonId;
  const statuses = (p: PathResponse) => p.units.flatMap((u) => u.lessons.map((l) => l.status));

  it('gives a new learner exactly one current lesson — the first — and locks the rest', async () => {
    const { token } = await guest();
    const p = await path(token);
    const all = statuses(p);
    expect(all.length).toBeGreaterThan(0);
    expect(all[0]).toBe('current');
    expect(all.slice(1).every((s) => s === 'locked')).toBe(true);
    expect(p.currentLessonId).toBe(p.units[0]?.lessons[0]?.id);
    // The path and the home screen agree on what comes next.
    expect(p.currentLessonId).toBe(await next(token));
  });

  it('marks a finished lesson complete and moves current on, still agreeing with progress', async () => {
    const { token, userId } = await guest();
    const first = (await path(token)).currentLessonId;
    if (first === null) throw new Error('no current lesson');
    await seedLessonCompleted(db, userId, first);
    const p = await path(token);
    const lessons = p.units.flatMap((u) => u.lessons);
    expect(lessons.find((l) => l.id === first)).toMatchObject({
      status: 'complete',
      timesCompleted: 1,
    });
    expect(p.currentLessonId).not.toBe(first);
    expect(p.currentLessonId).toBe(await next(token));
    expect(statuses(p).filter((s) => s === 'current').length).toBe(
      p.currentLessonId === null ? 0 : 1,
    );
  });

  it('carries a title only when both languages exist', async () => {
    const { token } = await guest();
    await seedTitle(db, 'unit', SEED_IDS.unit, { bn: 'বাজারে', en: 'At the bazaar' });
    const unit = (await path(token)).units.find((u) => u.id === SEED_IDS.unit);
    expect(unit?.title).toEqual({ bn: 'বাজারে', en: 'At the bazaar' });
    expect(
      unit?.lessons.every((l) => l.title === null || (l.title.bn !== '' && l.title.en !== '')),
    ).toBe(true);
  });

  it('is 401 without a token', async () => {
    expect((await get('/v1/learn/path')).statusCode).toBe(401);
  });
});
