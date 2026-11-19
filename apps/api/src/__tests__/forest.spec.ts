import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { systemClock } from '@boro/learning-engine';
import { AuthResponse, ForestResponse, JournalResponse } from '@boro/schemas';
import { createDb, seedJournal, seedMvp, type Database } from '@boro/db';
import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { AuthController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { ForestController } from '../modules/forest/forest.controller.js';
import { ForestService } from '../modules/forest/forest.service.js';
import { FOREST_SERVICE } from '../modules/forest/forest.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/** `GET /v1/forest` and the word journal (`05 §4.4`, `03 §7`), against a real Postgres. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('forest.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

describeDb('the forest and its word journal', () => {
  let db: Database;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
    @Module({
      controllers: [AuthController, ForestController],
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
        { provide: FOREST_SERVICE, useFactory: (): ForestService => new ForestService(db) },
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

  it('returns an empty forest for a learner with no tree yet', async () => {
    const { token } = await guest();
    const res = await get('/v1/forest', token);
    expect(res.statusCode, res.body).toBe(200);
    expect(ForestResponse.parse(res.json())).toEqual({
      forestScore: 0,
      trees: [],
      activeTreeId: null,
      totalMaturedWords: 0,
    });
  });

  it('pages a journal newest first, with no word twice, until nextCursor is null', async () => {
    const { token, userId } = await guest();
    const { treeId, wordIds } = await seedJournal(db, userId, 5);

    const forest = ForestResponse.parse((await get('/v1/forest', token)).json());
    expect(forest.activeTreeId).toBe(treeId);
    expect(forest.trees[0]).toMatchObject({
      species: 'hijol',
      ordinal: 1,
      vigour: 100,
      sealed: false,
    });

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const url = `/v1/forest/trees/${treeId}/journal?limit=2${cursor === null ? '' : `&cursor=${cursor}`}`;
      const res = await get(url, token);
      expect(res.statusCode, res.body).toBe(200);
      const page = JournalResponse.parse(res.json());
      seen.push(...page.data.map((e) => e.wordId));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor !== null && pages < 10);
    expect(pages).toBe(3);
    expect(seen).toEqual([...wordIds].reverse());
  });

  it("404s another learner's tree and 422s a cursor it did not issue", async () => {
    const owner = await guest();
    const { treeId } = await seedJournal(db, owner.userId, 1);
    const other = await guest();
    expect((await get(`/v1/forest/trees/${treeId}/journal`, other.token)).statusCode).toBe(404);
    expect(
      (await get(`/v1/forest/trees/${treeId}/journal?cursor=not-a-cursor`, owner.token)).statusCode,
    ).toBe(422);
  });

  it('is 401 with no token', async () => {
    expect((await get('/v1/forest')).statusCode).toBe(401);
  });
});
