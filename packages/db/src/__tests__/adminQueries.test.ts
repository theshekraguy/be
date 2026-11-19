import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { SEED_IDS, seedLearner, seedMvp } from '../seed/mvp.js';
import { seedLiveLesson } from '../seed/session.js';
import { listLessonVersions } from '../queries/publish.js';
import {
  bumpTokenVersion,
  findAdminByEmail,
  findAdminById,
  insertAudit,
  listAudit,
  listContent,
  pageAudit,
  seedAdmin,
  setContentStatus,
} from '../queries/admin.js';

/** Admin identity and audit against a REAL Postgres; skips loudly without one. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('adminQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

describeDb('admin queries', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  it('seeds an admin once, resets the password on re-run, and keeps one role row', async () => {
    const email = `a-${randomUUID()}@example.com`;
    const id = await seedAdmin(db, { email, passwordHash: 'h1', role: 'support' });
    const first = await findAdminByEmail(db, email);
    expect(first).toMatchObject({ userId: id, passwordHash: 'h1', roles: ['support'] });

    const again = await seedAdmin(db, { email, passwordHash: 'h2', role: 'support' });
    expect(again).toBe(id);
    const second = await findAdminById(db, id);
    expect(second).toMatchObject({ passwordHash: 'h2', roles: ['support'] });
    expect(second?.tokenVersion).toBe((first?.tokenVersion ?? 0) + 1);
    expect((await listAudit(db, id)).filter((a) => a.action === 'admin.seed')).toHaveLength(2);
  });

  it('reads a learner as an account with no roles, and an unknown one as null', async () => {
    const learner = await seedLearner(db, randomUUID());
    expect((await findAdminById(db, learner))?.roles).toEqual([]);
    expect(await findAdminById(db, randomUUID())).toBeNull();
    expect(await findAdminByEmail(db, `none-${randomUUID()}@example.com`)).toBeNull();
  });

  it('bumps the token version and appends audit rows with or without an actor', async () => {
    const email = `b-${randomUUID()}@example.com`;
    const id = await seedAdmin(db, { email, passwordHash: 'h', role: 'owner' });
    const before = (await findAdminById(db, id))?.tokenVersion ?? 0;
    await bumpTokenVersion(db, id);
    expect((await findAdminById(db, id))?.tokenVersion).toBe(before + 1);

    await insertAudit(db, { actorId: id, action: 'admin.logout', ip: '10.0.0.1', userAgent: 'ua' });
    const anonymous = (await listAudit(db, null)).length;
    await insertAudit(db, { actorId: null, action: 'admin.login_failed' });
    expect((await listAudit(db, null)).length).toBe(anonymous + 1);
    expect((await listAudit(db, id)).map((a) => a.action)).toContain('admin.logout');
  });

  it('freezes a lesson as a new version each time it goes live, and only then (AQ24)', async () => {
    const actorId = await seedLearner(db, randomUUID());
    const { lessonId } = await seedLiveLesson(db, { unitId: SEED_IDS.unit, exerciseCount: 2 });
    const move = (from: 'draft' | 'in_review' | 'live' | 'archived', to: typeof from) =>
      setContentStatus(db, {
        kind: 'lesson',
        id: lessonId,
        from,
        to,
        actorId,
        ip: null,
        userAgent: null,
      });

    expect(await move('live', 'archived')).toMatchObject({
      kind: 'changed',
      publishedVersion: null,
    });
    await move('archived', 'draft');
    await move('draft', 'in_review');
    expect(await move('in_review', 'live')).toMatchObject({ publishedVersion: 1 });
    expect(await move('in_review', 'live')).toMatchObject({ kind: 'stale', current: 'live' });

    const [v1] = await listLessonVersions(db, lessonId);
    expect(v1).toMatchObject({ version: 1, exerciseCount: 2, currentVersion: 1 });
    const audit = await pageAudit(db, { limit: 10, after: null, entityId: lessonId });
    expect(audit[0]?.after).toEqual({ status: 'live', publishedVersion: 1 });
  });

  it('lists content by kind with status, literal prefix and keyset paging (AQ23)', async () => {
    const a = await seedLiveLesson(db, { unitId: SEED_IDS.unit, exerciseCount: 1 });
    const b = await seedLiveLesson(db, { unitId: SEED_IDS.unit, exerciseCount: 1 });
    const found = await listContent(db, {
      kind: 'lesson',
      q: `q-${a.lessonId}`,
      limit: 10,
      after: null,
    });
    expect(found.map((r) => r.id)).toEqual([a.lessonId]);
    expect(await listContent(db, { kind: 'lesson', q: '%', limit: 10, after: null })).toEqual([]);
    const live = await listContent(db, { kind: 'lesson', status: 'live', limit: 1, after: null });
    expect(live).toHaveLength(1);
    const next = await listContent(db, {
      kind: 'lesson',
      status: 'live',
      limit: 50,
      after: { at: live[0]?.updatedAt as string, id: live[0]?.id as string },
    });
    expect(next.some((r) => r.id === live[0]?.id)).toBe(false);
    expect(
      [a.lessonId, b.lessonId].every((id) => [...live, ...next].some((r) => r.id === id)),
    ).toBe(true);
    const words = await listContent(db, { kind: 'word', limit: 5, after: null });
    expect(words.every((w) => typeof w.label === 'string')).toBe(true);
    const units = await listContent(db, { kind: 'unit', limit: 5, after: null });
    expect(units.length).toBeGreaterThan(0);
  });
});
