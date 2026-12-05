import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { entitlementsFor, systemClock } from '@boro/learning-engine';
import { AuthResponse, LessonPackContent, LessonPackManifest } from '@boro/schemas';
import {
  SEED_IDS,
  createDb,
  findOfflinePlayRecord,
  publishLessonVersion,
  schema,
  seedMvp,
  seedTitle,
  setContentStatus,
  type Database,
} from '@boro/db';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { AuthController } from '../modules/auth/auth.controller.js';
import { PackController } from '../modules/path/pack.controller.js';
import { PackService } from '../modules/path/pack.service.js';
import { PACK_SERVICE } from '../modules/path/path.tokens.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/** Lesson packs for offline play (`05 §8.4`, `24 §5` P96), against a real Postgres. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('pack.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

/**
 * Downloading is a Super feature (AQ32): learners in this set hold a comp period, so
 * the engine's own recompute makes them Super — the way a real comp would.
 */
const superLearners = new Set<string>();
const entitlementsOf = (userId: string) =>
  entitlementsFor(
    superLearners.has(userId) ? [{ source: 'comp', expiresAtMs: Date.now() + 86_400_000 }] : [],
    Date.now(),
  ).features;

describeDb('lesson packs', () => {
  let db: Database;
  let app: NestFastifyApplication;
  let token: string;
  let userId: string;

  // A unit of this file's own, far past the seed's ordinals, so parallel specs that add
  // lessons to the seed unit cannot change this pack.
  const unitId = randomUUID();
  const first = randomUUID(); // live, published
  const second = randomUUID(); // live, published
  const unpublished = randomUUID(); // live, never published
  const draft = randomUUID(); // published, then drafted

  async function lesson(id: string, ordinal: number, status: 'live' | 'draft'): Promise<void> {
    await db
      .insert(schema.lessons)
      .values({ id, unitId, slug: `pk-${id}`, ordinal, kind: 'lesson', status });
    const exId = randomUUID();
    await db.insert(schema.exercises).values({
      id: exId,
      lessonId: id,
      type: 'mcq_text',
      ordinal: 1,
      payload: {
        skillKey: 'vocabulary',
        prompt: { bn: 'প্রশ্ন', en: 'Question' },
        options: [
          { id: 'a', text: 'right' },
          { id: 'b', text: 'wrong' },
          { id: 'c', text: 'also wrong' },
        ],
      },
      answerKey: { exerciseId: exId, type: 'mcq_text', correct: 'a', alternates: [] },
      status: 'live',
    });
  }
  const publish = (lessonId: string): Promise<number> =>
    db.transaction((tx) => publishLessonVersion(tx, { lessonId, actorId: userId }));

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
    @Module({
      controllers: [AuthController, PackController],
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
          provide: PACK_SERVICE,
          useFactory: (): PackService =>
            new PackService(
              db,
              systemClock(() => Date.now()),
              entitlementsOf,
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

    const g = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: '10.31.0.1',
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    const body = AuthResponse.parse(g.json());
    token = body.tokens.accessToken;
    userId = body.user.id;
    superLearners.add(userId);

    await db.insert(schema.units).values({
      id: unitId,
      courseId: SEED_IDS.course,
      slug: `pk-${unitId}`,
      ordinal: randomInt(100_000, 2_000_000),
      band: 'beginner',
      cefr: 'A1',
      status: 'live',
    });
    // Inserted out of teaching order on purpose.
    await lesson(second, 2, 'live');
    await lesson(first, 1, 'live');
    await lesson(unpublished, 3, 'live');
    await lesson(draft, 4, 'live');
    await seedTitle(db, 'lesson', first, { bn: 'প্রথম পাঠ', en: 'First lesson' });
    await publish(first);
    await publish(second);
    await publish(draft);
    // Back to draft the way the admin screen does it; its snapshot stays (insert-only).
    const drafted = await setContentStatus(db, {
      kind: 'lesson',
      id: draft,
      from: 'live',
      to: 'draft',
      actorId: userId,
      ip: null,
      userAgent: null,
    });
    expect(drafted.kind).toBe('changed');
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  const get = (url: string, headers: Record<string, string> = {}, auth = true) =>
    app.inject({
      method: 'GET',
      url,
      headers: auth ? { authorization: `Bearer ${token}`, ...headers } : headers,
    });
  const manifest = async (): Promise<LessonPackManifest> => {
    const res = await get(`/v1/learn/units/${unitId}/pack`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    return LessonPackManifest.parse(res.json());
  };
  const pathOf = (url: string): string => new URL(url).pathname;

  it('serves exactly the bytes the manifest hashed, and they parse as the contract', async () => {
    const m = await manifest();
    expect(m.unitId).toBe(unitId);
    expect(m.audioAssetCount).toBe(0);
    expect(pathOf(m.url)).toBe(`/v1/learn/units/${unitId}/packs/${m.packId}`);
    expect(Date.parse(m.expiresAt)).toBeGreaterThan(Date.now());

    const res = await get(pathOf(m.url));
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.headers['etag']).toBe(`"${m.sha256}"`);
    expect(res.headers['cache-control']).toBe('private, max-age=31536000, immutable');
    const bytes = res.rawPayload;
    expect(bytes.length).toBe(m.sizeBytes);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(m.sha256);

    const content = LessonPackContent.parse(JSON.parse(bytes.toString('utf8')));
    expect(content.packId).toBe(m.packId);
    expect(content.version).toBe(m.version);
    expect(content.lessons[0]?.title).toEqual({ bn: 'প্রথম পাঠ', en: 'First lesson' });
    expect(content.lessons[1]?.title).toBeNull();
    expect(content.lessons[0]?.items[0]?.answerKey.correct).toBe('a');
  });

  it('records when this learner was first served the pack, and a later download never moves it (P131)', async () => {
    const m = await manifest();
    const res = await get(pathOf(m.url));
    expect(res.statusCode, res.body).toBe(200);
    const lesson = LessonPackContent.parse(JSON.parse(res.rawPayload.toString('utf8'))).lessons[0];
    if (lesson === undefined) throw new Error('no lesson in the pack');
    const args = { userId, lessonId: lesson.lessonId, lessonVersionId: lesson.lessonVersionId };
    const first = await findOfflinePlayRecord(db, args);
    expect(first?.packFirstServedAt).not.toBeNull();
    expect(Date.parse(first?.packFirstServedAt ?? '')).toBeLessThanOrEqual(Date.now());

    // Again, and as a 304: the first download stands.
    await get(pathOf(m.url));
    await get(pathOf(m.url), { 'if-none-match': `"${m.sha256}"` });
    expect(await findOfflinePlayRecord(db, args)).toEqual(first);
  });

  it('holds live, published lessons in teaching order, leaving out drafts and the unpublished', async () => {
    const m = await manifest();
    expect(m.lessonIds).toEqual([first, second]);
    // Three snapshots exist for the unit's lessons — the drafted one's included.
    expect(m.version).toBe(3);
  });

  it('answers a conditional request on the hash with 304 and no body', async () => {
    const m = await manifest();
    const res = await get(pathOf(m.url), { 'if-none-match': `W/"x", "${m.sha256}"` });
    expect(res.statusCode).toBe(304);
    expect(res.body).toBe('');
  });

  it('moves the hash, the id and the version on a publish, and the old id is gone', async () => {
    const before = await manifest();
    const republished = await publish(second);
    const after = await manifest();
    expect(after.sha256).not.toBe(before.sha256);
    expect(after.packId).not.toBe(before.packId);
    expect(after.version).toBe(before.version + 1);

    const stale = await get(pathOf(before.url));
    expect(stale.statusCode).toBe(404);
    expect(stale.json()).toMatchObject({ code: 'CONTENT_PACK_NOT_FOUND' });
    const fresh = await get(pathOf(after.url));
    expect(fresh.statusCode).toBe(200);
    // The lesson is shipped at its NEWEST snapshot, not an older one.
    const content = LessonPackContent.parse(fresh.json());
    expect(content.lessons.find((l) => l.lessonId === second)?.version).toBe(republished);
  });

  it('is 404 for an unknown unit, a malformed id, and a unit with nothing published', async () => {
    for (const id of [randomUUID(), 'not-a-uuid']) {
      const res = await get(`/v1/learn/units/${id}/pack`);
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ code: 'CONTENT_PACK_NOT_FOUND' });
    }
    const empty = randomUUID();
    await db.insert(schema.units).values({
      id: empty,
      courseId: SEED_IDS.course,
      slug: `pk-${empty}`,
      ordinal: randomInt(2_000_001, 4_000_000),
      band: 'beginner',
      cefr: 'A1',
      status: 'live',
    });
    expect((await get(`/v1/learn/units/${empty}/pack`)).statusCode).toBe(404);
  });

  /** A new guest learner, free unless added to `superLearners`. */
  async function learner(ip: string): Promise<{ token: string; userId: string }> {
    const g = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: ip,
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    const body = AuthResponse.parse(g.json());
    return { token: body.tokens.accessToken, userId: body.user.id };
  }
  /** The lesson's version in today's pack, read as the (Super) main learner. */
  async function latestVersionId(lessonId: string): Promise<string | undefined> {
    const m = await manifest();
    const content = LessonPackContent.parse((await get(pathOf(m.url))).json());
    return content.lessons.find((l) => l.lessonId === lessonId)?.lessonVersionId;
  }
  const as = (t: string, url: string, headers: Record<string, string> = {}) =>
    app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${t}`, ...headers } });

  describe('offline download is a Super feature (AQ32, P142)', () => {
    it('refuses a free learner the body — 402 ENTITLEMENT_REQUIRED, conditional or not — and records nothing', async () => {
      const free = await learner('10.31.0.2');
      // The manifest is the size, not the lessons: still served.
      const m = await as(free.token, `/v1/learn/units/${unitId}/pack`);
      expect(m.statusCode, m.body).toBe(200);
      const manifest = LessonPackManifest.parse(m.json());

      const conditional: Record<string, string> = { 'if-none-match': `"${manifest.sha256}"` };
      for (const headers of [{}, conditional]) {
        const res = await as(free.token, pathOf(manifest.url), headers);
        expect(res.statusCode).toBe(402);
        expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
        expect(res.json()).toMatchObject({ code: 'ENTITLEMENT_REQUIRED' });
      }
      const served = await findOfflinePlayRecord(db, {
        userId: free.userId,
        lessonId: first,
        lessonVersionId: (await latestVersionId(first)) ?? '',
      });
      expect(served?.packFirstServedAt ?? null).toBeNull();
    });

    it('serves a Super learner (comp) every unit, unlimited', async () => {
      const sup = await learner('10.31.0.3');
      superLearners.add(sup.userId);
      const m = LessonPackManifest.parse(
        (await as(sup.token, `/v1/learn/units/${unitId}/pack`)).json(),
      );
      expect((await as(sup.token, pathOf(m.url))).statusCode).toBe(200);
      expect(
        (await as(sup.token, pathOf(m.url), { 'if-none-match': `"${m.sha256}"` })).statusCode,
      ).toBe(304);
    });

    it('leaving Super stops new downloads but takes nothing away (P143)', async () => {
      const was = await learner('10.31.0.4');
      superLearners.add(was.userId);
      const m = LessonPackManifest.parse(
        (await as(was.token, `/v1/learn/units/${unitId}/pack`)).json(),
      );
      expect((await as(was.token, pathOf(m.url))).statusCode).toBe(200);
      const args = {
        userId: was.userId,
        lessonId: first,
        lessonVersionId: (await latestVersionId(first)) ?? '',
      };
      const before = await findOfflinePlayRecord(db, args);
      expect(before?.packFirstServedAt).not.toBeNull();

      superLearners.delete(was.userId);
      const again = await as(was.token, pathOf(m.url));
      expect(again.statusCode).toBe(402);
      expect(again.json()).toMatchObject({ code: 'ENTITLEMENT_REQUIRED' });
      // The download record that bounds offline replay of the pack they still have stays.
      expect(await findOfflinePlayRecord(db, args)).toEqual(before);
    });
  });

  it('is 401 without a token', async () => {
    const m = await manifest();
    expect((await get(`/v1/learn/units/${unitId}/pack`, {}, false)).statusCode).toBe(401);
    expect((await get(pathOf(m.url), {}, false)).statusCode).toBe(401);
  });
});
