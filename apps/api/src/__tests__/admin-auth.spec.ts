import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Controller, Get, Module, UseGuards, VersioningType } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { CONTENT_QUALITY, systemClock } from '@boro/learning-engine';
import {
  AdminContentListResponse,
  AdminMeResponse,
  AuditListResponse,
  ContentQualityListResponse,
  LearnerDetail,
  LearnerSearchResponse,
  AuthResponse,
  SetContentStatusResponse,
} from '@boro/schemas';
import {
  SEED_IDS,
  clearExerciseCardTarget,
  createDb,
  listAudit,
  listLessonVersions,
  seedAdmin,
  seedLiveLesson,
  seedMvp,
  seedReviewExercise,
  seedReviewWord,
  setExerciseTelemetry,
  type Database,
} from '@boro/db';

import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { AuthController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { hashPassword } from '../modules/auth/password.js';
import { AdminAuditController } from '../modules/admin/admin-audit.controller.js';
import { AdminAuthController } from '../modules/admin/admin-auth.controller.js';
import { AdminContentController } from '../modules/admin/admin-content.controller.js';
import { AdminQualityController } from '../modules/admin/admin-quality.controller.js';
import { AdminLearnersController } from '../modules/admin/admin-learners.controller.js';
import { AdminGuard, AdminRoles } from '../modules/admin/admin.guard.js';
import { AdminService } from '../modules/admin/admin.service.js';
import { ADMIN_SERVICE } from '../modules/admin/admin.tokens.js';
import { ADMIN_COOKIE } from '../modules/admin/admin-session.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/** Admin auth — `20 §5.3`, AQ16 — against a real Postgres. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('admin-auth.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

const SECRET = 's'.repeat(48);
const PASSWORD = 'correct horse battery staple';

/** Routes that exist only to prove the RBAC guard. */
@Controller({ path: 'admin/probe', version: '1' })
@UseGuards(AdminGuard)
class ProbeController {
  @Get('support')
  @AdminRoles('support')
  support(): { ok: true } {
    return { ok: true };
  }

  /** No `@AdminRoles` — must fail closed. */
  @Get('undecorated')
  undecorated(): { ok: true } {
    return { ok: true };
  }
}

async function build(db: Database, secret: string | null): Promise<NestFastifyApplication> {
  @Module({
    controllers: [
      AuthController,
      AdminAuthController,
      AdminAuditController,
      AdminContentController,
      AdminLearnersController,
      AdminQualityController,
      ProbeController,
    ],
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
        provide: ADMIN_SERVICE,
        useFactory: (): AdminService =>
          new AdminService(
            db,
            systemClock(() => Date.now()),
            {
              sessionSecret: secret,
              sessionTtlSeconds: 3600,
            },
          ),
      },
      AdminGuard,
      AuthGuard,
      OptionalAuthGuard,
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

describeDb('admin auth — 20 §5.3, AQ16', () => {
  let db: Database;
  let app: NestFastifyApplication;
  let off: NestFastifyApplication;
  let ip = 0;
  const nextIp = (): string => `10.9.0.${(ip += 1)}`;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
    app = await build(db, SECRET);
    off = await build(db, null);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await off?.close();
  });

  async function admin(
    role:
      | 'owner'
      | 'admin'
      | 'support'
      | 'analyst'
      | 'content_editor'
      | 'content_reviewer'
      | 'readonly' = 'owner',
  ) {
    const email = `admin-${randomUUID()}@example.com`;
    const userId = await seedAdmin(db, { email, passwordHash: await hashPassword(PASSWORD), role });
    return { email, userId };
  }

  const login = (
    email: string,
    password = PASSWORD,
    opts: { csrf?: boolean; from?: string } = {},
  ) =>
    app.inject({
      method: 'POST',
      url: '/v1/admin/auth/login',
      remoteAddress: opts.from ?? nextIp(),
      headers: {
        'content-type': 'application/json',
        ...(opts.csrf === false ? {} : { 'x-boro-admin': '1' }),
      },
      payload: { email, password },
    });

  const cookieOf = (res: { headers: Record<string, unknown> }): string => {
    const set = String(res.headers['set-cookie'] ?? '');
    return set.split(';')[0] ?? '';
  };

  const get = (url: string, cookie: string | null, csrf = true) =>
    app.inject({
      method: 'GET',
      url,
      headers: {
        ...(cookie === null ? {} : { cookie }),
        ...(csrf ? { 'x-boro-admin': '1' } : {}),
      },
    });

  it('signs in with an httpOnly, Secure, SameSite=Strict cookie and audits it', async () => {
    const { email, userId } = await admin();
    const res = await login(email);
    expect(res.statusCode, res.body).toBe(204);
    const set = String(res.headers['set-cookie']);
    expect(set).toMatch(new RegExp(`^${ADMIN_COOKIE}=`));
    expect(set).toContain('HttpOnly');
    expect(set).toContain('Secure');
    expect(set).toContain('SameSite=Strict');

    const me = await get('/v1/admin/auth/me', cookieOf(res));
    expect(me.statusCode, me.body).toBe(200);
    expect(AdminMeResponse.parse(me.json())).toEqual({ userId, roles: ['owner'] });
    expect((await listAudit(db, userId)).map((a) => a.action)).toEqual(
      expect.arrayContaining(['admin.seed', 'admin.login']),
    );
  });

  it('refuses a wrong password, a learner with no role, and audits the failure', async () => {
    const { email } = await admin();
    const before = (await listAudit(db, null)).length;
    expect((await login(email, 'wrong password')).statusCode).toBe(401);

    // A real learner account with the right password but no admin role.
    const learnerEmail = `learner-${randomUUID()}@example.com`;
    const reg = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      remoteAddress: nextIp(),
      headers: { 'content-type': 'application/json' },
      payload: {
        email: learnerEmail,
        password: PASSWORD,
        displayName: 'L',
        deviceInstallId: randomUUID(),
      },
    });
    expect(reg.statusCode, reg.body).toBeLessThan(300);
    const learner = await login(learnerEmail);
    expect(learner.statusCode).toBe(401);
    expect(learner.json()).toMatchObject({ code: 'CREDENTIALS_INVALID' });
    expect((await listAudit(db, null)).length).toBe(before + 2);
  });

  it('never accepts a learner JWT on an admin route', async () => {
    const g = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: nextIp(),
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    const token = AuthResponse.parse(g.json()).tokens.accessToken;
    const res = await app.inject({
      method: 'GET',
      url: '/v1/admin/auth/me',
      headers: { authorization: `Bearer ${token}`, 'x-boro-admin': '1' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('requires the CSRF header on login and on every admin request', async () => {
    const { email } = await admin();
    expect((await login(email, PASSWORD, { csrf: false })).statusCode).toBe(403);
    const cookie = cookieOf(await login(email));
    expect((await get('/v1/admin/auth/me', cookie, false)).statusCode).toBe(403);
  });

  it('enforces roles on every route and fails closed without a roles decorator', async () => {
    const support = await admin('support');
    const analyst = await admin('analyst');
    const owner = await admin('owner');
    const sc = cookieOf(await login(support.email));
    const ac = cookieOf(await login(analyst.email));
    const oc = cookieOf(await login(owner.email));
    expect((await get('/v1/admin/probe/support', sc)).statusCode).toBe(200);
    expect((await get('/v1/admin/probe/support', ac)).statusCode).toBe(403);
    expect((await get('/v1/admin/probe/support', oc)).statusCode).toBe(200);
    expect((await get('/v1/admin/probe/undecorated', oc)).statusCode).toBe(403);
  });

  describe('GET /v1/admin/audit (AQ21)', () => {
    it('lets admin and owner read it, and refuses support and analysts', async () => {
      const support = await admin('support');
      const analyst = await admin('analyst');
      const owner = await admin('owner');
      expect((await get('/v1/admin/audit', cookieOf(await login(support.email)))).statusCode).toBe(
        403,
      );
      expect((await get('/v1/admin/audit', cookieOf(await login(analyst.email)))).statusCode).toBe(
        403,
      );
      const oc = cookieOf(await login(owner.email));
      expect((await get('/v1/admin/audit', oc)).statusCode).toBe(200);
      expect((await get('/v1/admin/audit', oc, false)).statusCode).toBe(403);
      expect((await get('/v1/admin/audit', null)).statusCode).toBe(401);
    });

    it('filters by actor and pages newest first without overlap', async () => {
      const owner = await admin('owner');
      // Three more audited events for this actor: sign-ins.
      for (let i = 0; i < 3; i++) await login(owner.email);
      const oc = cookieOf(await login(owner.email));
      const url = `/v1/admin/audit?actorId=${owner.userId}&limit=2`;

      const first = AuditListResponse.parse((await get(url, oc)).json());
      expect(first.data).toHaveLength(2);
      expect(first.data.every((e) => e.actorId === owner.userId)).toBe(true);
      expect(first.nextCursor).not.toBeNull();

      const seen = [...first.data];
      let cursor = first.nextCursor;
      while (cursor !== null) {
        const page = AuditListResponse.parse(
          (await get(`${url}&cursor=${encodeURIComponent(cursor)}`, oc)).json(),
        );
        seen.push(...page.data);
        cursor = page.nextCursor;
      }
      const ids = seen.map((e) => e.id);
      expect(new Set(ids).size).toBe(ids.length);
      const times = seen.map((e) => Date.parse(e.at));
      expect([...times].sort((a, b) => b - a)).toEqual(times);
      // admin.seed + 4 sign-ins (3 in the loop, 1 for the cookie), all this actor's.
      expect(seen.filter((e) => e.action === 'admin.login').length).toBe(4);

      const logins = AuditListResponse.parse(
        (
          await get(`/v1/admin/audit?actorId=${owner.userId}&action=admin.login&limit=100`, oc)
        ).json(),
      );
      expect(logins.data.every((e) => e.action === 'admin.login')).toBe(true);
      expect(logins.data).toHaveLength(4);
    });

    it('refuses an unreadable cursor with 422', async () => {
      const owner = await admin('owner');
      const oc = cookieOf(await login(owner.email));
      expect((await get('/v1/admin/audit?cursor=not-a-cursor', oc)).statusCode).toBe(422);
    });
  });

  describe('PATCH /v1/admin/content/:kind/:id/status (AQ22)', () => {
    const patch = (cookie: string, kind: string, id: string, from: string, to: string) =>
      app.inject({
        method: 'PATCH',
        url: `/v1/admin/content/${kind}/${id}/status`,
        remoteAddress: nextIp(),
        headers: { cookie, 'x-boro-admin': '1', 'content-type': 'application/json' },
        payload: { from, to },
      });

    it('walks a lesson through the workflow, each move by a role allowed to make it, audited', async () => {
      const { lessonId } = await seedLiveLesson(db, { unitId: SEED_IDS.unit, exerciseCount: 1 });
      const adminC = cookieOf(await login((await admin('admin')).email));
      const editor = await admin('content_editor');
      const editorC = cookieOf(await login(editor.email));
      const reviewerC = cookieOf(await login((await admin('content_reviewer')).email));

      expect((await patch(adminC, 'lesson', lessonId, 'live', 'archived')).statusCode).toBe(200);
      expect((await patch(adminC, 'lesson', lessonId, 'archived', 'draft')).statusCode).toBe(200);
      expect((await patch(editorC, 'lesson', lessonId, 'draft', 'in_review')).statusCode).toBe(200);
      // I6: the editor cannot approve; the reviewer can.
      expect((await patch(editorC, 'lesson', lessonId, 'in_review', 'live')).statusCode).toBe(403);
      const live = await patch(reviewerC, 'lesson', lessonId, 'in_review', 'live');
      expect(live.statusCode, live.body).toBe(200);
      expect(SetContentStatusResponse.parse(live.json())).toEqual({
        kind: 'lesson',
        id: lessonId,
        status: 'live',
        publishedVersion: 1,
      });
      // AQ24: going live froze the lesson as version 1, with its one live exercise.
      const [v1] = await listLessonVersions(db, lessonId);
      expect(v1).toMatchObject({ version: 1, exerciseCount: 1, currentVersion: 1 });
      expect(v1?.checksumHex).toMatch(/^[0-9a-f]{64}$/);

      const trail = AuditListResponse.parse(
        (await get(`/v1/admin/audit?entityId=${lessonId}&action=content.status`, adminC)).json(),
      );
      expect(trail.data.map((e) => e.after)).toEqual([
        { status: 'live', publishedVersion: 1 },
        { status: 'in_review' },
        { status: 'draft' },
        { status: 'archived' },
      ]);
      expect(trail.data[2]?.before).toEqual({ status: 'archived' });

      // A second approval after another review is a NEW version; the old one stays.
      expect((await patch(adminC, 'lesson', lessonId, 'live', 'archived')).statusCode).toBe(200);
      expect((await patch(adminC, 'lesson', lessonId, 'archived', 'draft')).statusCode).toBe(200);
      expect((await patch(adminC, 'lesson', lessonId, 'draft', 'in_review')).statusCode).toBe(200);
      const again = SetContentStatusResponse.parse(
        (await patch(adminC, 'lesson', lessonId, 'in_review', 'live')).json(),
      );
      expect(again.publishedVersion).toBe(2);
      const versions = await listLessonVersions(db, lessonId);
      expect(versions.map((v) => v.version)).toEqual([2, 1]);
      expect(versions[0]?.currentVersion).toBe(2);
      // The version number is inside the frozen payload, so each snapshot hashes apart.
      expect(versions[0]?.checksumHex).toMatch(/^[0-9a-f]{64}$/);
      expect(versions[0]?.checksumHex).not.toBe(versions[1]?.checksumHex);
    });

    it('refuses a skipped review (422), a stale status (409), a missing row (404) and non-content roles (403)', async () => {
      const { lessonId } = await seedLiveLesson(db, { unitId: SEED_IDS.unit, exerciseCount: 1 });
      const ownerC = cookieOf(await login((await admin('owner')).email));
      const supportC = cookieOf(await login((await admin('support')).email));

      expect((await patch(ownerC, 'lesson', lessonId, 'draft', 'live')).statusCode).toBe(422);
      const stale = await patch(ownerC, 'lesson', lessonId, 'draft', 'in_review');
      expect(stale.statusCode).toBe(409);
      expect(stale.json()).toMatchObject({ code: 'CONFLICT' });
      expect((await patch(ownerC, 'unit', randomUUID(), 'draft', 'in_review')).statusCode).toBe(
        404,
      );
      expect((await patch(supportC, 'lesson', lessonId, 'live', 'archived')).statusCode).toBe(403);
      expect((await patch(ownerC, 'exam', lessonId, 'live', 'archived')).statusCode).toBe(422);
      // Nothing above changed the lesson: it is still live. Archiving publishes nothing.
      const archived = await patch(ownerC, 'lesson', lessonId, 'live', 'archived');
      expect(archived.statusCode).toBe(200);
      expect(SetContentStatusResponse.parse(archived.json()).publishedVersion).toBeNull();
      expect(await listLessonVersions(db, lessonId)).toEqual([]);
    });

    it('refuses lesson → live when an exercise has no card target (EXT-1 / DBQ11)', async () => {
      const { lessonId, exerciseIds } = await seedLiveLesson(db, {
        unitId: SEED_IDS.unit,
        exerciseCount: 1,
      });
      const exerciseId = exerciseIds[0] as string;
      await clearExerciseCardTarget(db, exerciseId);
      const ownerC = cookieOf(await login((await admin('owner')).email));

      expect((await patch(ownerC, 'lesson', lessonId, 'live', 'archived')).statusCode).toBe(200);
      expect((await patch(ownerC, 'lesson', lessonId, 'archived', 'draft')).statusCode).toBe(200);
      expect((await patch(ownerC, 'lesson', lessonId, 'draft', 'in_review')).statusCode).toBe(200);

      const refused = await patch(ownerC, 'lesson', lessonId, 'in_review', 'live');
      expect(refused.statusCode).toBe(422);
      expect(refused.json()).toMatchObject({
        code: 'VALIDATION_FAILED',
        fields: [{ path: `exercises.${exerciseId}`, code: 'exercise_target_missing' }],
      });
      expect(await listLessonVersions(db, lessonId)).toEqual([]);

      const trail = AuditListResponse.parse(
        (await get(`/v1/admin/audit?entityId=${lessonId}&action=content.status`, ownerC)).json(),
      );
      expect(trail.data.every((e) => (e.after as { status?: string }).status !== 'live')).toBe(
        true,
      );
    });
  });

  describe('PATCH /v1/admin/content/word/:id/status — NQ5', () => {
    it('refuses word → live when the word fails 09 §4.1, by the same rule as the editor', async () => {
      const w = await seedReviewWord(db);
      const ownerC = cookieOf(await login((await admin('owner')).email));
      const refused = await app.inject({
        method: 'PATCH',
        url: `/v1/admin/content/word/${w.wordId}/status`,
        remoteAddress: nextIp(),
        headers: { cookie: ownerC, 'x-boro-admin': '1', 'content-type': 'application/json' },
        payload: { from: 'in_review', to: 'live' },
      });
      expect(refused.statusCode).toBe(422);
      expect(refused.json()).toMatchObject({
        code: 'WORD_NOT_READY',
        fields: expect.arrayContaining([{ path: 'senses.0.glossBn', code: 'too_few_glosses' }]),
      });
      const trail = AuditListResponse.parse(
        (await get(`/v1/admin/audit?entityId=${w.wordId}&action=content.status`, ownerC)).json(),
      );
      expect(trail.data).toEqual([]);
      // Moves that make nothing live are not gated.
      const back = await app.inject({
        method: 'PATCH',
        url: `/v1/admin/content/word/${w.wordId}/status`,
        remoteAddress: nextIp(),
        headers: { cookie: ownerC, 'x-boro-admin': '1', 'content-type': 'application/json' },
        payload: { from: 'in_review', to: 'draft' },
      });
      expect(back.statusCode, back.body).toBe(200);
    });
  });

  describe('GET /v1/admin/content (AQ23)', () => {
    it('lists one kind newest change first, filters by status and slug prefix, and pages', async () => {
      const made = [];
      for (let i = 0; i < 3; i++) {
        made.push((await seedLiveLesson(db, { unitId: SEED_IDS.unit, exerciseCount: 1 })).lessonId);
      }
      const rc = cookieOf(await login((await admin('readonly')).email));
      const page = AdminContentListResponse.parse(
        (await get('/v1/admin/content?kind=lesson&status=live&limit=100', rc)).json(),
      );
      expect(page.data.every((i) => i.kind === 'lesson' && i.status === 'live')).toBe(true);
      expect(made.every((id) => page.data.some((i) => i.id === id))).toBe(true);
      const times = page.data.map((i) => Date.parse(i.updatedAt));
      expect([...times].sort((a, b) => b - a)).toEqual(times);

      // Slugs are `q-<id>`: a prefix finds exactly that lesson.
      const one = made[0] as string;
      const found = AdminContentListResponse.parse(
        (await get(`/v1/admin/content?kind=lesson&q=q-${one}`, rc)).json(),
      );
      expect(found.data.map((i) => i.id)).toEqual([one]);
      expect(found.data[0]?.label).toBe(`q-${one}`);

      // A `%` is a literal character, not "match everything".
      const literal = AdminContentListResponse.parse(
        (await get('/v1/admin/content?kind=lesson&q=%25', rc)).json(),
      );
      expect(literal.data).toEqual([]);

      const first = AdminContentListResponse.parse(
        (await get('/v1/admin/content?kind=lesson&limit=1', rc)).json(),
      );
      expect(first.nextCursor).not.toBeNull();
      const second = AdminContentListResponse.parse(
        (
          await get(
            `/v1/admin/content?kind=lesson&limit=1&cursor=${encodeURIComponent(first.nextCursor as string)}`,
            rc,
          )
        ).json(),
      );
      expect(second.data[0]?.id).not.toBe(first.data[0]?.id);
    });

    it('refuses an unknown kind (422) and a signed-out caller (401)', async () => {
      const rc = cookieOf(await login((await admin('readonly')).email));
      expect((await get('/v1/admin/content?kind=exam', rc)).statusCode).toBe(422);
      expect((await get('/v1/admin/content?kind=lesson', null)).statusCode).toBe(401);
    });
  });

  describe('POST /v1/admin/learners/search, GET /v1/admin/learners/:id (AQ25)', () => {
    const search = (cookie: string, q: string) =>
      app.inject({
        method: 'POST',
        url: '/v1/admin/learners/search',
        remoteAddress: nextIp(),
        headers: { cookie, 'x-boro-admin': '1', 'content-type': 'application/json' },
        payload: { q },
      });

    async function learner(): Promise<{ id: string; email: string }> {
      const email = `Learner-${randomUUID()}@Example.com`;
      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        remoteAddress: nextIp(),
        headers: { 'content-type': 'application/json' },
        payload: {
          email,
          password: 'a-good-password',
          displayName: 'রহিম',
          deviceInstallId: randomUUID(),
        },
      });
      expect(res.statusCode, res.body).toBe(201);
      return { id: AuthResponse.parse(res.json()).user.id, email };
    }

    it('finds a learner by email or id, masks the email in results, and audits without the query', async () => {
      const l = await learner();
      const support = await admin('support');
      const sc = cookieOf(await login(support.email));

      const byEmail = LearnerSearchResponse.parse((await search(sc, l.email.toLowerCase())).json());
      expect(byEmail.data.map((h) => h.id)).toEqual([l.id]);
      expect(byEmail.data[0]?.emailMasked).toBe('l***@example.com');
      expect(JSON.stringify(byEmail)).not.toContain(l.email.toLowerCase());

      const byId = LearnerSearchResponse.parse((await search(sc, l.id)).json());
      expect(byId.data.map((h) => h.displayName)).toEqual(['রহিম']);

      const trail = await listAudit(db, support.userId);
      expect(trail.map((e) => e.action).filter((a) => a === 'learner.search')).toHaveLength(2);
      const rows = AuditListResponse.parse(
        (
          await get(
            `/v1/admin/audit?actorId=${support.userId}&action=learner.search`,
            cookieOf(await login((await admin('owner')).email)),
          )
        ).json(),
      );
      expect(rows.data.map((e) => e.after)).toEqual([
        { match: 'id', results: 1 },
        { match: 'email', results: 1 },
      ]);
      expect(JSON.stringify(rows)).not.toContain('example.com');
    });

    it('shows one learner, audited against them; 404 for nobody', async () => {
      const l = await learner();
      const support = await admin('support');
      const sc = cookieOf(await login(support.email));
      const detail = await get(`/v1/admin/learners/${l.id}`, sc);
      expect(detail.statusCode, detail.body).toBe(200);
      expect(LearnerDetail.parse(detail.json())).toMatchObject({
        id: l.id,
        email: l.email.toLowerCase(),
        isGuest: false,
        status: 'active',
        level: { band: 'beginner', subLevel: 1 },
        totals: { xp: 0, pearls: 0, lessonsCompleted: 0, openMistakes: 0 },
        streak: { current: 0, longest: 0, lastActiveDate: null },
        forest: { trees: 0, maturedWords: 0 },
      });
      const views = AuditListResponse.parse(
        (
          await get(
            `/v1/admin/audit?entityId=${l.id}&action=learner.view`,
            cookieOf(await login((await admin('owner')).email)),
          )
        ).json(),
      );
      expect(views.data.map((e) => e.actorId)).toEqual([support.userId]);
      expect((await get(`/v1/admin/learners/${randomUUID()}`, sc)).statusCode).toBe(404);
    });

    it('is support and admin only, and refuses a one-letter search', async () => {
      const ac = cookieOf(await login((await admin('analyst')).email));
      const ec = cookieOf(await login((await admin('content_editor')).email));
      expect((await search(ac, 'ab')).statusCode).toBe(403);
      expect((await search(ec, 'ab')).statusCode).toBe(403);
      const adm = cookieOf(await login((await admin('admin')).email));
      expect((await search(adm, 'ab')).statusCode).toBe(200);
      // The old query-string route is gone: nothing reads a search from a URL.
      expect((await get('/v1/admin/learners?q=ab', adm)).statusCode).toBe(404);
      expect((await search(adm, 'a')).statusCode).toBe(422);
    });
  });

  describe('GET /v1/admin/quality (T-072a)', () => {
    /** attempts desc, then id desc — the list's total order. */
    const byQualityOrder = (
      a: { attempts: number; id: string },
      b: { attempts: number; id: string },
    ): number => {
      if (a.attempts !== b.attempts) return b.attempts - a.attempts;
      return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
    };

    it('lets editors, analysts and readonly read it, and refuses support', async () => {
      for (const role of [
        'owner',
        'admin',
        'content_editor',
        'content_reviewer',
        'analyst',
        'readonly',
      ] as const) {
        const cookie = cookieOf(await login((await admin(role)).email));
        expect((await get('/v1/admin/quality', cookie)).statusCode).toBe(200);
      }
      const support = cookieOf(await login((await admin('support')).email));
      expect((await get('/v1/admin/quality', support)).statusCode).toBe(403);
      expect((await get('/v1/admin/quality', null)).statusCode).toBe(401);
    });

    it('returns each flag, pages without overlap, and hides an item under minAttempts', async () => {
      const { minAttempts } = CONTENT_QUALITY;
      const lesson = await seedLiveLesson(db, { unitId: SEED_IDS.unit, exerciseCount: 1 });
      const easyId = lesson.exerciseIds[0] as string;
      await setExerciseTelemetry(db, easyId, {
        attemptsCount: 300,
        correctRate: 0.99,
        irtDiscrimination: 0.9,
        medianElapsedMs: 1500,
      });

      const add = async (
        attempts: number,
        correctRate: number | null,
        irtDiscrimination: number | null,
        medianElapsedMs: number | null,
        status?: 'draft',
      ): Promise<string> => {
        const id = await seedReviewExercise(db, { type: 'mcq_text', status: status ?? 'live' });
        await setExerciseTelemetry(db, id, {
          attemptsCount: attempts,
          correctRate,
          irtDiscrimination,
          medianElapsedMs,
        });
        return id;
      };

      const bothId = await add(300, 0.99, 0.1, 4000);
      const hardId = await add(200, 0.1, 0.9, 2000);
      const hardTie = await add(200, 0.1, 0.9, 2100);
      const discId = await add(80, 0.6, 0.1, 800);
      const atMin = await add(minAttempts, 0.1, 0.9, null);
      const under = await add(minAttempts - 1, 0.01, 0.01, 100);
      const draft = await add(500, 0.01, 0.01, 100, 'draft');
      const healthy = await add(400, 0.6, 0.9, 100);

      const rc = cookieOf(await login((await admin('content_editor')).email));
      const page = ContentQualityListResponse.parse(
        (await get('/v1/admin/quality?limit=100', rc)).json(),
      );
      const listed = new Set(page.data.map((i) => i.exerciseId));
      expect(listed.has(easyId)).toBe(true);
      expect(listed.has(bothId)).toBe(true);
      expect(listed.has(hardId)).toBe(true);
      expect(listed.has(discId)).toBe(true);
      expect(listed.has(atMin)).toBe(true);
      expect(listed.has(under)).toBe(false);
      expect(listed.has(draft)).toBe(false);
      expect(listed.has(healthy)).toBe(false);

      const easy = page.data.find((i) => i.exerciseId === easyId);
      expect(easy).toMatchObject({
        lessonId: lesson.lessonId,
        type: 'mcq_text',
        attempts: 300,
        medianElapsedMs: 1500,
        flags: ['too_easy'],
      });
      expect(easy?.correctRate).toBeCloseTo(0.99, 2);
      expect(page.data.find((i) => i.exerciseId === bothId)?.flags).toEqual([
        'too_easy',
        'non_discriminating',
      ]);
      expect(page.data.find((i) => i.exerciseId === hardId)?.flags).toEqual(['too_hard']);
      expect(page.data.find((i) => i.exerciseId === discId)?.flags).toEqual(['non_discriminating']);
      expect(page.data.find((i) => i.exerciseId === atMin)?.lessonId).toBeNull();

      const tooEasy = ContentQualityListResponse.parse(
        (await get('/v1/admin/quality?flag=too_easy&limit=100', rc)).json(),
      );
      expect(tooEasy.data.every((i) => i.flags.includes('too_easy'))).toBe(true);
      expect(tooEasy.data.some((i) => i.exerciseId === easyId)).toBe(true);
      expect(tooEasy.data.some((i) => i.exerciseId === bothId)).toBe(true);
      expect(tooEasy.data.some((i) => i.exerciseId === hardId)).toBe(false);
      expect(tooEasy.data.some((i) => i.exerciseId === discId)).toBe(false);

      const tooHardIds = [hardId, hardTie, atMin];
      const tooHard = ContentQualityListResponse.parse(
        (await get('/v1/admin/quality?flag=too_hard&limit=100', rc)).json(),
      );
      expect(tooHard.data.every((i) => i.flags.includes('too_hard'))).toBe(true);
      expect(tooHard.data.some((i) => i.exerciseId === easyId)).toBe(false);

      const nondisc = ContentQualityListResponse.parse(
        (await get('/v1/admin/quality?flag=non_discriminating&limit=100', rc)).json(),
      );
      expect(nondisc.data.every((i) => i.flags.includes('non_discriminating'))).toBe(true);
      expect(nondisc.data.some((i) => i.exerciseId === bothId)).toBe(true);
      expect(nondisc.data.some((i) => i.exerciseId === discId)).toBe(true);
      expect(nondisc.data.some((i) => i.exerciseId === easyId)).toBe(false);

      const seen: string[] = [];
      let cursor: string | null = null;
      for (let n = 0; n < 30; n += 1) {
        const url = `/v1/admin/quality?flag=too_hard&limit=1${
          cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`
        }`;
        const p = ContentQualityListResponse.parse((await get(url, rc)).json());
        const row = p.data[0];
        if (row === undefined) break;
        seen.push(row.exerciseId);
        if (p.nextCursor === null) break;
        cursor = p.nextCursor;
      }
      expect(new Set(seen).size).toBe(seen.length);
      const hardOrder = [
        { id: hardId, attempts: 200 },
        { id: hardTie, attempts: 200 },
        { id: atMin, attempts: minAttempts },
      ]
        .sort(byQualityOrder)
        .map((r) => r.id);
      expect(seen.filter((id) => tooHardIds.includes(id))).toEqual(hardOrder);

      expect((await get('/v1/admin/quality?flag=abandoned', rc)).statusCode).toBe(422);
      expect((await get('/v1/admin/quality?cursor=not-a-cursor', rc)).statusCode).toBe(422);
    });
  });

  it('logs out server-side: the old cookie stops working at once', async () => {
    const { email, userId } = await admin();
    const cookie = cookieOf(await login(email));
    const out = await app.inject({
      method: 'POST',
      url: '/v1/admin/auth/logout',
      headers: { cookie, 'x-boro-admin': '1' },
    });
    expect(out.statusCode, out.body).toBe(204);
    expect(String(out.headers['set-cookie'])).toContain('Max-Age=0');
    expect((await get('/v1/admin/auth/me', cookie)).statusCode).toBe(401);
    expect((await listAudit(db, userId)).map((a) => a.action)).toContain('admin.logout');
  });

  it('401s no cookie and a forged one', async () => {
    expect((await get('/v1/admin/auth/me', null)).statusCode).toBe(401);
    expect((await get('/v1/admin/auth/me', `${ADMIN_COOKIE}=forged.mac`)).statusCode).toBe(401);
  });

  it('locks an account after 5 failures, even with the right password next', async () => {
    const { email } = await admin();
    for (let i = 0; i < 5; i += 1) {
      expect((await login(email, 'nope')).statusCode).toBe(401);
    }
    expect((await login(email)).statusCode).toBe(429);
  });

  it('is invisible when ADMIN_SESSION_SECRET is unset', async () => {
    const res = await off.inject({
      method: 'POST',
      url: '/v1/admin/auth/login',
      headers: { 'content-type': 'application/json', 'x-boro-admin': '1' },
      payload: { email: 'x@example.com', password: PASSWORD },
    });
    expect(res.statusCode).toBe(404);
    expect((await off.inject({ method: 'GET', url: '/v1/admin/auth/me' })).statusCode).toBe(404);
  });
});
