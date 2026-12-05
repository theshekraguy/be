import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { ENTITLEMENTS, systemClock } from '@boro/learning-engine';
import {
  AuthResponse,
  CompleteSessionResponse,
  CreateSessionResponse,
  LessonPackContent,
  LessonPackManifest,
  SubmitAnswerResponse,
} from '@boro/schemas';
import { createDb, seedShowcase, showcasePlan, type Database } from '@boro/db';
import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { IdempotencyInterceptor } from '../common/interceptors/idempotency.interceptor.js';
import { MemoryIdempotencyStore } from '../common/interceptors/memory-idempotency.store.js';
import { LearnController } from '../modules/learn/learn.controller.js';
import { LearnService } from '../modules/learn/learn.service.js';
import { LEARN_SERVICE } from '../modules/learn/learn.tokens.js';
import { PackController } from '../modules/path/pack.controller.js';
import { PackService } from '../modules/path/pack.service.js';
import { PACK_SERVICE } from '../modules/path/path.tokens.js';
import { AuthController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/**
 * The showcase dev fixture (`packages/db` `seed/showcase.ts`) played through the real
 * endpoints against a real Postgres: every lesson starts, every item it serves is graded
 * correct with the fixture's own answer, every lesson completes, every checkpoint passes,
 * and every unit's offline pack parses. Skipped without `DATABASE_URL`.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('showcase.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

describeDb('showcase fixture — played end to end', () => {
  let db: Database;
  let app: NestFastifyApplication;
  let token = '';
  const plan = showcasePlan();

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedShowcase(db);
    @Module({
      controllers: [AuthController, LearnController, PackController],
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
          provide: PACK_SERVICE,
          useFactory: (): PackService =>
            new PackService(
              db,
              systemClock(() => Date.now()),
              // The content is under test, not the tier: downloading is Super's (AQ32).
              () => ENTITLEMENTS.super,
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
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalFilters(new ProblemFilter('https://boroeilish.com/problems'));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    const g = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: '10.77.0.1',
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    expect(g.statusCode, g.body).toBe(200);
    token = AuthResponse.parse(g.json()).tokens.accessToken;
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  const headers = (): Record<string, string> => ({
    'content-type': 'application/json',
    authorization: `Bearer ${token}`,
    'idempotency-key': randomUUID(),
  });

  it('serves, grades correct, and completes every lesson in path order', async () => {
    for (const lesson of plan.units.flatMap((u) => u.lessons)) {
      const created = await app.inject({
        method: 'POST',
        url: '/v1/learn/lesson-sessions',
        headers: headers(),
        payload: {
          lessonId: lesson.id,
          mode: 'normal',
          clientStartedAt: new Date().toISOString(),
          tzOffsetMinutes: 360,
        },
      });
      expect(created.statusCode, `${lesson.slug}: ${created.body}`).toBe(201);
      const session = CreateSessionResponse.parse(created.json());
      // A later lesson may carry due reviews of earlier showcase items; every one of
      // them is a showcase item too, so the fixture knows its answer.
      for (const id of lesson.items.map((i) => i.id)) {
        expect(session.items.map((i) => i.itemId)).toContain(id);
      }

      const summaries = [];
      for (const item of session.items) {
        const answer = plan.answers.get(item.itemId);
        expect(answer, `${lesson.slug}: no answer for ${item.itemId}`).toBeDefined();
        const res = await app.inject({
          method: 'POST',
          url: `/v1/learn/lesson-sessions/${session.sessionId}/answers`,
          headers: headers(),
          payload: {
            itemId: item.itemId,
            answer,
            elapsedMs: 4000,
            attemptNo: 1,
            usedHint: false,
            usedExplain: false,
            clientTs: new Date().toISOString(),
            tzOffsetMinutes: 360,
          },
        });
        expect(res.statusCode, `${lesson.slug} ${item.exercise.type}: ${res.body}`).toBe(201);
        const graded = SubmitAnswerResponse.parse(res.json());
        expect(graded.correct, `${lesson.slug} ${item.exercise.type}`).toBe(true);
        expect(graded.matchKind).toBe('exact');
        summaries.push({
          itemId: item.itemId,
          correct: true,
          attempts: 1,
          elapsedMs: 4000,
          skillKey: item.exercise.skillKey,
        });
      }

      const done = await app.inject({
        method: 'POST',
        url: `/v1/learn/lesson-sessions/${session.sessionId}/complete`,
        headers: headers(),
        payload: {
          clientCompletedAt: new Date().toISOString(),
          tzOffsetMinutes: 360,
          answers: summaries,
        },
      });
      expect(done.statusCode, `${lesson.slug}: ${done.body}`).toBe(200);
      const body = CompleteSessionResponse.parse(done.json());
      if (lesson.kind === 'checkpoint') {
        expect(body.checkpoint?.passed, lesson.slug).toBe(true);
      } else {
        expect(body.checkpoint).toBeNull();
      }
    }
  }, 120_000);

  it('offers every unit as an offline pack holding all five lessons', async () => {
    for (const unit of plan.units) {
      const m = await app.inject({
        method: 'GET',
        url: `/v1/learn/units/${unit.id}/pack`,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(m.statusCode, m.body).toBe(200);
      const manifest = LessonPackManifest.parse(m.json());
      expect(manifest.lessonIds).toEqual(unit.lessons.map((l) => l.id));

      const b = await app.inject({
        method: 'GET',
        url: new URL(manifest.url).pathname,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(b.statusCode, b.body).toBe(200);
      const pack = LessonPackContent.parse(JSON.parse(b.body));
      expect(pack.lessons.map((l) => l.items.length)).toEqual(
        unit.lessons.map((l) => l.items.length),
      );
      expect(pack.lessons.every((l) => l.title !== null)).toBe(true);
    }
  });
});
