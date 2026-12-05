import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { C, systemClock } from '@boro/learning-engine';
import { AuthResponse, VocabPacksResponse, VocabPackWordsResponse } from '@boro/schemas';
import { createDb, seedMvp, seedVocabCard, seedVocabPack, type Database } from '@boro/db';
import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { AuthController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { VocabController } from '../modules/vocab/vocab.controller.js';
import { VocabService } from '../modules/vocab/vocab.service.js';
import { VOCAB_SERVICE } from '../modules/vocab/vocab.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/** `GET /v1/vocab/packs` and pack words (AQ29), against a real Postgres. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('vocab.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

describeDb('vocabulary packs', () => {
  let db: Database;
  let app: NestFastifyApplication;
  const suffix = randomUUID().slice(0, 8);

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
    @Module({
      controllers: [AuthController, VocabController],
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
          provide: VOCAB_SERVICE,
          useFactory: (): VocabService =>
            new VocabService(
              db,
              systemClock(() => Date.now()),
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
      remoteAddress: `10.6.0.${ip}`,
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

  it('lists live packs ordered by type and omits drafts', async () => {
    await seedVocabPack(db, {
      slug: `api-freq-${suffix}`,
      packType: 'frequency',
      ordinal: 1,
      title: { bn: 'ঘনত্ব', en: 'Frequency' },
      words: [{ lemma: `api-a-${suffix}`, ordinal: 1 }],
    });
    await seedVocabPack(db, {
      slug: `api-func-${suffix}`,
      packType: 'function',
      ordinal: 1,
      title: { bn: 'কাজের', en: 'Function' },
      words: [{ lemma: `api-b-${suffix}`, ordinal: 1 }],
    });
    await seedVocabPack(db, {
      slug: `api-draft-${suffix}`,
      packType: 'exam',
      status: 'draft',
      words: [{ lemma: `api-d-${suffix}`, ordinal: 1 }],
    });

    const { token } = await guest();
    const res = await get('/v1/vocab/packs', token);
    expect(res.statusCode, res.body).toBe(200);
    const body = VocabPacksResponse.parse(res.json());
    const slugs = body.data.map((p) => p.slug);
    expect(slugs).toContain(`api-freq-${suffix}`);
    expect(slugs).toContain(`api-func-${suffix}`);
    expect(slugs).not.toContain(`api-draft-${suffix}`);
    expect(slugs.indexOf(`api-freq-${suffix}`)).toBeLessThan(slugs.indexOf(`api-func-${suffix}`));
  });

  it('pages words, exposes mnemonic when live, and reports statuses', async () => {
    const pack = await seedVocabPack(db, {
      slug: `api-words-${suffix}`,
      packType: 'bd_context',
      title: { bn: 'শব্দ', en: 'Words' },
      words: [
        {
          lemma: `api-w1-${suffix}`,
          ordinal: 1,
          withMnemonic: true,
          glossBn2: 'দ্বিতীয় অর্থ',
          exampleBn: 'বাংলায় উদাহরণ।',
        },
        { lemma: `api-w2-${suffix}`, ordinal: 2 },
        { lemma: `api-w3-${suffix}`, ordinal: 3 },
      ],
    });
    const { token, userId } = await guest();
    const learningSense = pack.senseIds[0];
    const matureSense = pack.senseIds[1];
    if (learningSense === undefined || matureSense === undefined) throw new Error('senses');
    await seedVocabCard(db, { userId, senseId: learningSense, scheduledDays: 3 });
    await seedVocabCard(db, {
      userId,
      senseId: matureSense,
      scheduledDays: C.srs.maturityDays,
    });

    const page1 = await get(`/v1/vocab/packs/${pack.slug}/words?limit=2`, token);
    expect(page1.statusCode, page1.body).toBe(200);
    const first = VocabPackWordsResponse.parse(page1.json());
    expect(first.data).toHaveLength(2);
    expect(first.data[0]?.mnemonic?.body).toContain('মনে রাখো');
    expect(first.data[1]?.mnemonic).toBeNull();
    // The second gloss and the example's Bangla, when authored (P158).
    expect(first.data[0]?.glossBn2).toBe('দ্বিতীয় অর্থ');
    expect(first.data[0]?.exampleBn).toBe('বাংলায় উদাহরণ।');
    expect(first.data[1]?.glossBn2).toBeNull();
    expect(first.data[1]?.exampleBn).toBeNull();
    expect(first.data[0]?.status).toBe('learning');
    expect(first.data[1]?.status).toBe('mature');
    expect(first.pack.wordCount).toBe(3);
    expect(first.pack.startedCount).toBe(2);
    expect(first.pack.matureCount).toBe(1);
    expect(first.nextCursor).not.toBeNull();

    const page2 = await get(
      `/v1/vocab/packs/${pack.slug}/words?limit=2&cursor=${first.nextCursor}`,
      token,
    );
    expect(page2.statusCode, page2.body).toBe(200);
    const second = VocabPackWordsResponse.parse(page2.json());
    expect(second.data).toHaveLength(1);
    expect(second.data[0]?.status).toBe('new');
    expect(second.nextCursor).toBeNull();
  });

  it('404s an unknown slug, 422s a bad cursor/limit, and 401s without a token', async () => {
    const { token } = await guest();
    expect((await get(`/v1/vocab/packs/no-such-${suffix}/words`, token)).statusCode).toBe(404);
    expect(
      (await get(`/v1/vocab/packs/api-words-${suffix}/words?cursor=not-a-cursor`, token))
        .statusCode,
    ).toBe(422);
    expect(
      (await get(`/v1/vocab/packs/api-words-${suffix}/words?limit=99`, token)).statusCode,
    ).toBe(422);
    expect((await get('/v1/vocab/packs')).statusCode).toBe(401);
  });
});
