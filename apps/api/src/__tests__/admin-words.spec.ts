import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { WORD_LIVE_GAP_CODES, systemClock } from '@boro/learning-engine';
import {
  AdminWordDetail,
  AdminWordLiveGap,
  AdminWordQueueResponse,
  AdminWordReviewResponse,
  AuditListResponse,
  Problem,
} from '@boro/schemas';
import {
  createDb,
  inspectReviewWord,
  seedAdmin,
  seedMvp,
  seedReviewWord,
  type Database,
} from '@boro/db';

import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { hashPassword } from '../modules/auth/password.js';
import { AdminAuditController } from '../modules/admin/admin-audit.controller.js';
import { AdminAuthController } from '../modules/admin/admin-auth.controller.js';
import { AdminWordsController } from '../modules/admin/admin-words.controller.js';
import { AdminGuard } from '../modules/admin/admin.guard.js';
import { AdminService } from '../modules/admin/admin.service.js';
import { ADMIN_SERVICE } from '../modules/admin/admin.tokens.js';

/** The word editor — `20 §5.3` screen 1, T-071, AQ33 — against a real Postgres. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('admin-words.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

const SECRET = 'w'.repeat(48);
const PASSWORD = 'correct horse battery staple';

type Role =
  'owner' | 'admin' | 'support' | 'analyst' | 'content_editor' | 'content_reviewer' | 'readonly';

async function build(db: Database): Promise<NestFastifyApplication> {
  @Module({
    controllers: [AdminAuthController, AdminAuditController, AdminWordsController],
    providers: [
      {
        provide: ADMIN_SERVICE,
        useFactory: (): AdminService =>
          new AdminService(
            db,
            systemClock(() => Date.now()),
            {
              sessionSecret: SECRET,
              sessionTtlSeconds: 3600,
            },
          ),
      },
      AdminGuard,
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

describeDb('admin word editor — 20 §5.3 screen 1, T-071, AQ33', () => {
  let db: Database;
  let app: NestFastifyApplication;
  let ip = 0;
  const nextIp = (): string => `10.71.0.${(ip += 1)}`;
  const cookies = new Map<Role, { cookie: string; userId: string }>();

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
    app = await build(db);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  /** One signed-in admin per role, made once: the login limiter allows 10 per IP. */
  async function as(role: Role): Promise<{ cookie: string; userId: string }> {
    const known = cookies.get(role);
    if (known !== undefined) return known;
    const email = `words-${role}-${randomUUID()}@example.com`;
    const userId = await seedAdmin(db, { email, passwordHash: await hashPassword(PASSWORD), role });
    const res = await app.inject({
      method: 'POST',
      url: '/v1/admin/auth/login',
      remoteAddress: nextIp(),
      headers: { 'content-type': 'application/json', 'x-boro-admin': '1' },
      payload: { email, password: PASSWORD },
    });
    expect(res.statusCode, res.body).toBe(204);
    const cookie = String(res.headers['set-cookie'] ?? '').split(';')[0] ?? '';
    const made = { cookie, userId };
    cookies.set(role, made);
    return made;
  }

  const get = (url: string, cookie: string | null) =>
    app.inject({
      method: 'GET',
      url,
      headers: { ...(cookie === null ? {} : { cookie }), 'x-boro-admin': '1' },
    });

  const send = (method: 'PATCH' | 'POST', url: string, cookie: string, payload: unknown) =>
    app.inject({
      method,
      url,
      remoteAddress: nextIp(),
      headers: { cookie, 'x-boro-admin': '1', 'content-type': 'application/json' },
      payload: payload as Record<string, unknown>,
    });

  async function detail(id: string): Promise<AdminWordDetail> {
    const res = await get(`/v1/admin/words/${id}`, (await as('readonly')).cookie);
    expect(res.statusCode, res.body).toBe(200);
    return AdminWordDetail.parse(res.json());
  }

  async function trail(id: string, action: string) {
    const res = await get(
      `/v1/admin/audit?entityId=${id}&action=${action}`,
      (await as('admin')).cookie,
    );
    return AuditListResponse.parse(res.json()).data;
  }

  describe('GET /v1/admin/words', () => {
    it('walks one status most-frequent first, unranked last, without overlap, with a total', async () => {
      const top = await seedReviewWord(db, { frequencyRank: 1 });
      const next = await seedReviewWord(db, { frequencyRank: 2 });
      const unranked = await seedReviewWord(db, { frequencyRank: null });
      const drafted = await seedReviewWord(db, { frequencyRank: 1, status: 'draft' });
      const { cookie } = await as('analyst');

      const seen: { id: string; rank: number | null; status: string }[] = [];
      let total = -1;
      let cursor: string | null = null;
      do {
        const url: string =
          cursor === null
            ? '/v1/admin/words?limit=2'
            : `/v1/admin/words?limit=2&cursor=${encodeURIComponent(cursor)}`;
        const res = await get(url, cookie);
        expect(res.statusCode, res.body).toBe(200);
        const page = AdminWordQueueResponse.parse(res.json());
        expect(page.data.length).toBeLessThanOrEqual(2);
        total = page.total;
        seen.push(...page.data.map((w) => ({ id: w.id, rank: w.frequencyRank, status: w.status })));
        cursor = page.nextCursor;
      } while (cursor !== null);

      // Default status is in_review; every word of it, once each, and the count agrees.
      expect(seen.every((w) => w.status === 'in_review')).toBe(true);
      expect(new Set(seen.map((w) => w.id)).size).toBe(seen.length);
      expect(seen.length).toBe(total);
      const ids = seen.map((w) => w.id);
      expect(ids).not.toContain(drafted.wordId);
      expect(ids.indexOf(top.wordId)).toBeLessThan(ids.indexOf(next.wordId));
      expect(ids.indexOf(next.wordId)).toBeLessThan(ids.indexOf(unranked.wordId));
      const ranks = seen.map((w) => w.rank ?? Number.MAX_SAFE_INTEGER);
      expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);

      const drafts = AdminWordQueueResponse.parse(
        (await get('/v1/admin/words?status=draft&limit=100', cookie)).json(),
      );
      expect(drafts.data.every((w) => w.status === 'draft')).toBe(true);
      expect(drafts.data.map((w) => w.id)).toContain(drafted.wordId);
    });

    it('refuses a bad cursor or status (422) and a signed-out caller (401)', async () => {
      const { cookie } = await as('readonly');
      expect((await get('/v1/admin/words?cursor=nope', cookie)).statusCode).toBe(422);
      expect((await get('/v1/admin/words?status=retired', cookie)).statusCode).toBe(422);
      expect((await get('/v1/admin/words', null)).statusCode).toBe(401);
    });
  });

  describe('GET /v1/admin/words/:id', () => {
    it('returns the word whole: senses, Bangla texts, candidates oldest first, packs, family', async () => {
      const w = await seedReviewWord(db, { wordFamily: ['reluctance (n)', 'reluctantly (adv)'] });
      const word = await detail(w.wordId);
      expect(word).toMatchObject({
        id: w.wordId,
        lemma: w.lemma,
        cefr: 'B2',
        band: 'medium',
        frequencyRank: 4211,
        ipaGb: '/rɪˈlʌktənt/',
        status: 'in_review',
        audioGbId: null,
        wordFamily: ['reluctance (n)', 'reluctantly (adv)'],
        lastReview: null,
        packs: [{ id: w.packId, packType: 'frequency', status: 'live' }],
      });
      const sense = word.senses[0];
      expect(sense).toMatchObject({
        id: w.senseId,
        glossBn: 'অনিচ্ছুক',
        defSimpleEn: 'not wanting to do something',
        collocations: ['reluctant to admit'],
      });
      expect(sense?.examples.map((e) => [e.id, e.textBn])).toEqual([
        [w.exampleIds[0], 'সে কথা বলতে অনিচ্ছুক ছিল।'],
        [w.exampleIds[1], null],
      ]);
      expect(sense?.mnemonics.map((m) => m.id)).toEqual([...w.mnemonicIds]);
    });

    it('is 404 for no such word and 422 for a malformed id', async () => {
      const { cookie } = await as('readonly');
      expect((await get(`/v1/admin/words/${randomUUID()}`, cookie)).statusCode).toBe(404);
      expect((await get('/v1/admin/words/not-a-uuid', cookie)).statusCode).toBe(422);
    });
  });

  describe('PATCH /v1/admin/words/:id', () => {
    it('edits fields and Bangla texts, audits only what changed, and returns the new version', async () => {
      const w = await seedReviewWord(db);
      const before = await detail(w.wordId);
      const editor = await as('content_editor');
      const res = await send('PATCH', `/v1/admin/words/${w.wordId}`, editor.cookie, {
        expectedUpdatedAt: before.updatedAt,
        ipaGb: '/rɪˈlʌk.tənt/',
        cefr: 'B1',
        wordFamily: ['reluctance (n)'],
        senses: [
          {
            id: w.senseId,
            glossBn: 'অনিচ্ছুক, রাজি নয়',
            // Unchanged: must not appear in the audit row.
            defSimpleEn: 'not wanting to do something',
            collocations: ['reluctant to admit', 'deeply reluctant'],
          },
        ],
        examples: [{ id: w.exampleIds[1], textBn: 'সে অনিচ্ছাভরে মাথা নাড়ল।' }],
      });
      expect(res.statusCode, res.body).toBe(200);
      const after = AdminWordDetail.parse(res.json());
      expect(after.ipaGb).toBe('/rɪˈlʌk.tənt/');
      expect(after.cefr).toBe('B1');
      expect(after.wordFamily).toEqual(['reluctance (n)']);
      expect(after.senses[0]?.glossBn).toBe('অনিচ্ছুক, রাজি নয়');
      expect(after.senses[0]?.collocations).toEqual(['reluctant to admit', 'deeply reluctant']);
      expect(after.senses[0]?.examples[1]?.textBn).toBe('সে অনিচ্ছাভরে মাথা নাড়ল।');
      expect(after.updatedAt).not.toBe(before.updatedAt);

      // A new Bangla text on a word under review is a draft until the word is approved.
      const state = await inspectReviewWord(db, w);
      expect(state.texts.find((t) => t.entityId === w.exampleIds[1])).toEqual({
        entityId: w.exampleIds[1],
        status: 'draft',
        updatedBy: editor.userId,
      });

      const rows = await trail(w.wordId, 'word.edit');
      expect(rows).toHaveLength(1);
      expect(rows[0]?.actorId).toBe(editor.userId);
      expect(rows[0]?.before).toEqual({
        cefr: 'B2',
        ipaGb: '/rɪˈlʌktənt/',
        wordFamily: [],
        senses: {
          [w.senseId]: { glossBn: 'অনিচ্ছুক', collocations: ['reluctant to admit'] },
        },
        examples: { [w.exampleIds[1]]: { textBn: null } },
      });
      expect(rows[0]?.after).toEqual({
        cefr: 'B1',
        ipaGb: '/rɪˈlʌk.tənt/',
        wordFamily: ['reluctance (n)'],
        senses: {
          [w.senseId]: {
            glossBn: 'অনিচ্ছুক, রাজি নয়',
            collocations: ['reluctant to admit', 'deeply reluctant'],
          },
        },
        examples: { [w.exampleIds[1]]: { textBn: 'সে অনিচ্ছাভরে মাথা নাড়ল।' } },
      });

      // The same values again change nothing and write no audit row.
      const again = await send('PATCH', `/v1/admin/words/${w.wordId}`, editor.cookie, {
        expectedUpdatedAt: after.updatedAt,
        cefr: 'B1',
      });
      expect(again.statusCode).toBe(200);
      expect(AdminWordDetail.parse(again.json()).updatedAt).toBe(after.updatedAt);
      expect(await trail(w.wordId, 'word.edit')).toHaveLength(1);
    });

    it('refuses a stale version (409) and ids that are not this word’s (422), changing nothing', async () => {
      const w = await seedReviewWord(db);
      const other = await seedReviewWord(db);
      const shown = await detail(w.wordId);
      const { cookie } = await as('content_reviewer');

      const first = await send('PATCH', `/v1/admin/words/${w.wordId}`, cookie, {
        expectedUpdatedAt: shown.updatedAt,
        ipaUs: '/rɪˈlʌktənt/',
      });
      expect(first.statusCode).toBe(200);
      const stale = await send('PATCH', `/v1/admin/words/${w.wordId}`, cookie, {
        expectedUpdatedAt: shown.updatedAt,
        ipaUs: '/x/',
      });
      expect(stale.statusCode).toBe(409);
      expect(stale.json()).toMatchObject({ code: 'CONFLICT' });

      const fresh = await detail(w.wordId);
      const foreign = await send('PATCH', `/v1/admin/words/${w.wordId}`, cookie, {
        expectedUpdatedAt: fresh.updatedAt,
        senses: [{ id: other.senseId, glossBn: 'x' }],
        examples: [{ id: other.exampleIds[0], textEn: 'x' }],
      });
      expect(foreign.statusCode).toBe(422);
      expect(foreign.json()).toMatchObject({
        code: 'VALIDATION_FAILED',
        fields: [
          { path: 'senses.0.id', code: 'not_on_word' },
          { path: 'examples.0.id', code: 'not_on_word' },
        ],
      });
      expect((await detail(other.wordId)).senses[0]?.glossBn).toBe('অনিচ্ছুক');
      expect(await trail(w.wordId, 'word.edit')).toHaveLength(1);
      expect(
        (
          await send('PATCH', `/v1/admin/words/${randomUUID()}`, cookie, {
            expectedUpdatedAt: fresh.updatedAt,
            ipaUs: '/x/',
          })
        ).statusCode,
      ).toBe(404);
    });

    it('lets only reviewers and admins edit a live word (P101, I6), and no non-content role at all', async () => {
      const w = await seedReviewWord(db, { status: 'live' });
      const shown = await detail(w.wordId);
      const body = {
        expectedUpdatedAt: shown.updatedAt,
        senses: [{ id: w.senseId, glossBn: 'নতুন' }],
      };

      expect(
        (
          await send(
            'PATCH',
            `/v1/admin/words/${w.wordId}`,
            (await as('content_editor')).cookie,
            body,
          )
        ).statusCode,
      ).toBe(403);
      for (const role of ['support', 'analyst', 'readonly'] as const) {
        expect(
          (await send('PATCH', `/v1/admin/words/${w.wordId}`, (await as(role)).cookie, body))
            .statusCode,
        ).toBe(403);
      }
      expect(await trail(w.wordId, 'word.edit')).toHaveLength(0);

      const ok = await send(
        'PATCH',
        `/v1/admin/words/${w.wordId}`,
        (await as('content_reviewer')).cookie,
        body,
      );
      expect(ok.statusCode, ok.body).toBe(200);
      expect(AdminWordDetail.parse(ok.json()).senses[0]?.glossBn).toBe('নতুন');
      expect(await trail(w.wordId, 'word.edit')).toHaveLength(1);
    });
  });

  describe('POST /v1/admin/words/:id/approve', () => {
    it('refuses a word that fails 09 §4.1 with each missing item, and changes nothing (NQ5)', async () => {
      const w = await seedReviewWord(db, { liveMnemonic: true });
      const shown = await detail(w.wordId);
      const body = {
        expectedUpdatedAt: shown.updatedAt,
        mnemonicIds: [w.mnemonicIds[1]],
        note: 'second candidate lands on the meaning',
      };

      // I6 comes first: the editor cannot approve, ready or not.
      const editor = await send(
        'POST',
        `/v1/admin/words/${w.wordId}/approve`,
        (await as('content_editor')).cookie,
        body,
      );
      expect(editor.statusCode).toBe(403);
      expect(
        (
          await send(
            'POST',
            `/v1/admin/words/${w.wordId}/approve`,
            (await as('support')).cookie,
            body,
          )
        ).statusCode,
      ).toBe(403);

      // The seeded word is the pipeline's draft: one stored gloss (DBQ12 (d)), one
      // example without Bangla, no audio anywhere (T-015), no US IPA.
      const reviewer = await as('content_reviewer');
      const res = await send('POST', `/v1/admin/words/${w.wordId}/approve`, reviewer.cookie, body);
      expect(res.statusCode, res.body).toBe(422);
      const problem = Problem.parse(res.json());
      expect(problem.code).toBe('WORD_NOT_READY');
      expect(problem.fields).toEqual([
        { path: 'senses.0.glossBn', code: 'too_few_glosses' },
        { path: 'senses.0.examples.0.audioId', code: 'example_audio_missing' },
        { path: 'senses.0.examples.1.textBn', code: 'example_bn_missing' },
        { path: 'senses.0.examples.1.audioId', code: 'example_audio_missing' },
        { path: 'ipaUs', code: 'ipa_missing' },
        { path: 'audio', code: 'word_audio_missing' },
      ]);
      // Every code is the contract's; no prose.
      for (const f of problem.fields ?? [])
        expect(AdminWordLiveGap.safeParse(f.code).success).toBe(true);
      expect(problem.detail ?? '').not.toMatch(/gloss|audio/i);

      // Nothing was written: still in review at the same version, no review record.
      const word = await detail(w.wordId);
      expect(word.status).toBe('in_review');
      expect(word.updatedAt).toBe(shown.updatedAt);
      expect(word.lastReview).toBeNull();
      expect(word.senses[0]?.status).toBe('draft');
      const state = await inspectReviewWord(db, w);
      expect(state.liveMnemonicIds).toEqual([w.liveMnemonicId]);
      expect(state.texts.map((t) => t.status)).toEqual(['draft', 'draft']);
      expect(state.review).toEqual({ reviewedBy: null, reviewedAt: null, reviewerNote: null });
      expect(await trail(w.wordId, 'word.approve')).toHaveLength(0);
    });

    it('counts the second gloss (DBQ12 (d)): a sense with both is no longer refused for glosses', async () => {
      const w = await seedReviewWord(db);
      const shown = await detail(w.wordId);
      const { cookie } = await as('content_reviewer');
      const edited = await send('PATCH', `/v1/admin/words/${w.wordId}`, cookie, {
        expectedUpdatedAt: shown.updatedAt,
        senses: [{ id: w.senseId, glossBn2: 'রাজি নয়', bdErrorNote: 'অনেকে reluctant for বলে।' }],
      });
      expect(edited.statusCode, edited.body).toBe(200);
      const word = AdminWordDetail.parse(edited.json());
      expect(word.senses[0]).toMatchObject({
        glossBn: 'অনিচ্ছুক',
        glossBn2: 'রাজি নয়',
        bdErrorNote: 'অনেকে reluctant for বলে।',
      });
      const [row] = await trail(w.wordId, 'word.edit');
      expect(row?.after).toEqual({
        senses: { [w.senseId]: { glossBn2: 'রাজি নয়', bdErrorNote: 'অনেকে reluctant for বলে।' } },
      });

      const res = await send('POST', `/v1/admin/words/${w.wordId}/approve`, cookie, {
        expectedUpdatedAt: word.updatedAt,
      });
      expect(res.statusCode).toBe(422);
      const codes = (Problem.parse(res.json()).fields ?? []).map((f) => f.code);
      expect(codes).not.toContain('too_few_glosses');
      // Audio (T-015) still refuses it.
      expect(codes).toContain('word_audio_missing');
    });

    it('names a missing CEFR, band and pack too, and the gap codes are the engine’s', async () => {
      const w = await seedReviewWord(db, { inPack: false });
      const shown = await detail(w.wordId);
      const { cookie } = await as('content_reviewer');
      const cleared = await send('PATCH', `/v1/admin/words/${w.wordId}`, cookie, {
        expectedUpdatedAt: shown.updatedAt,
        cefr: null,
        band: null,
      });
      expect(cleared.statusCode, cleared.body).toBe(200);
      const res = await send('POST', `/v1/admin/words/${w.wordId}/approve`, cookie, {
        expectedUpdatedAt: AdminWordDetail.parse(cleared.json()).updatedAt,
      });
      expect(res.statusCode).toBe(422);
      expect(Problem.parse(res.json()).fields?.slice(-3)).toEqual([
        { path: 'cefr', code: 'cefr_missing' },
        { path: 'band', code: 'band_missing' },
        { path: 'packs', code: 'no_pack' },
      ]);
      expect([...AdminWordLiveGap.options].sort()).toEqual([...WORD_LIVE_GAP_CODES].sort());
    });

    it('refuses two picks for one sense, a pick from another word, a draft word and a stale version', async () => {
      const w = await seedReviewWord(db);
      const other = await seedReviewWord(db);
      const shown = await detail(w.wordId);
      const { cookie } = await as('content_reviewer');
      const approve = (body: unknown, id = w.wordId) =>
        send('POST', `/v1/admin/words/${id}/approve`, cookie, body);

      const twice = await approve({
        expectedUpdatedAt: shown.updatedAt,
        mnemonicIds: [w.mnemonicIds[0], w.mnemonicIds[1]],
      });
      expect(twice.statusCode).toBe(422);
      expect(twice.json()).toMatchObject({
        fields: [{ path: 'mnemonicIds.1', code: 'one_per_sense' }],
      });
      const foreign = await approve({
        expectedUpdatedAt: shown.updatedAt,
        mnemonicIds: [other.mnemonicIds[0]],
      });
      expect(foreign.statusCode).toBe(422);
      expect(foreign.json()).toMatchObject({
        fields: [{ path: 'mnemonicIds.0', code: 'not_on_word' }],
      });
      expect((await approve({ expectedUpdatedAt: '2020-01-01T00:00:00.000Z' })).statusCode).toBe(
        409,
      );
      // Nothing above changed it.
      expect((await detail(w.wordId)).status).toBe('in_review');
      expect(
        (await detail(other.wordId)).senses[0]?.mnemonics.every((m) => m.status === 'draft'),
      ).toBe(true);
      expect(await trail(w.wordId, 'word.approve')).toHaveLength(0);

      const draft = await seedReviewWord(db, { status: 'draft' });
      const draftShown = await detail(draft.wordId);
      expect(
        (await approve({ expectedUpdatedAt: draftShown.updatedAt }, draft.wordId)).statusCode,
      ).toBe(409);
      expect((await approve({ expectedUpdatedAt: shown.updatedAt }, randomUUID())).statusCode).toBe(
        404,
      );
    });
  });

  describe('POST /v1/admin/words/:id/reject', () => {
    it('sends the word back to draft with its reason, audited; the reason is required', async () => {
      const w = await seedReviewWord(db);
      const shown = await detail(w.wordId);
      const editor = await as('content_editor');

      const noReason = await send('POST', `/v1/admin/words/${w.wordId}/reject`, editor.cookie, {
        expectedUpdatedAt: shown.updatedAt,
      });
      expect(noReason.statusCode).toBe(422);
      expect(
        (
          await send('POST', `/v1/admin/words/${w.wordId}/reject`, (await as('analyst')).cookie, {
            expectedUpdatedAt: shown.updatedAt,
            note: 'x',
          })
        ).statusCode,
      ).toBe(403);

      // `canTransition` lets an editor withdraw work from review (AQ22).
      const res = await send('POST', `/v1/admin/words/${w.wordId}/reject`, editor.cookie, {
        expectedUpdatedAt: shown.updatedAt,
        note: 'the gloss is literary Bangla',
      });
      expect(res.statusCode, res.body).toBe(200);
      const out = AdminWordReviewResponse.parse(res.json());
      expect(out).toMatchObject({
        status: 'draft',
        review: { decision: 'reject', by: editor.userId, note: 'the gloss is literary Bangla' },
      });
      const word = await detail(w.wordId);
      expect(word.status).toBe('draft');
      expect(word.lastReview).toEqual(out.review);
      // DBQ12 (a): the word carries the reviewer, time and note, as the audit row does.
      expect((await inspectReviewWord(db, w)).review).toEqual({
        reviewedBy: editor.userId,
        reviewedAt: expect.any(String),
        reviewerNote: 'the gloss is literary Bangla',
      });
      expect(Date.parse((await inspectReviewWord(db, w)).review.reviewedAt ?? '')).toBe(
        Date.parse(out.review.at),
      );
      // A rejection makes nothing live.
      expect(word.senses[0]?.status).toBe('draft');
      expect(word.senses[0]?.mnemonics.every((m) => m.status === 'draft')).toBe(true);

      const rows = await trail(w.wordId, 'word.reject');
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        actorId: editor.userId,
        before: { status: 'in_review' },
        after: { status: 'draft', note: 'the gloss is literary Bangla' },
      });
    });
  });
});
