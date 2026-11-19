import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { seedLearner, seedMvp } from '../seed/mvp.js';
import {
  bumpTokenVersion,
  findAdminByEmail,
  findAdminById,
  insertAudit,
  listAudit,
  seedAdmin,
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
});
