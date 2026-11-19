import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createDb, type Database } from '../client.js';
import { seedMvp } from '../seed/mvp.js';
import { userProfiles, users } from '../schema/identity.js';
import { findLearners, loadLearnerSummary } from '../queries/learners.js';

/** Learner support reads (AQ25) against a REAL Postgres; skips loudly without one. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('learnerQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

describeDb('learner support queries', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  async function learner(): Promise<{ id: string; email: string; username: string }> {
    const id = randomUUID();
    const tag = id.slice(0, 8);
    const email = `Support-${tag}@Example.com`;
    const username = `sup_${tag}`;
    await db.insert(users).values({ id, email, username, status: 'active' });
    await db.insert(userProfiles).values({ userId: id, displayName: 'করিম' });
    return { id, email, username };
  }

  it('matches an exact id, a case-insensitive exact email, and a literal username prefix', async () => {
    const l = await learner();
    expect(
      (await findLearners(db, { match: 'id', value: l.id, limit: 20 })).map((r) => r.id),
    ).toEqual([l.id]);
    const byEmail = await findLearners(db, {
      match: 'email',
      value: l.email.toUpperCase(),
      limit: 20,
    });
    expect(byEmail.map((r) => r.id)).toEqual([l.id]);
    const byName = await findLearners(db, {
      match: 'username',
      value: l.username.slice(0, 9),
      limit: 20,
    });
    expect(byName.map((r) => r.id)).toContain(l.id);
    // `%` is a literal, not "anything".
    const literal = await findLearners(db, { match: 'username', value: 'sup%', limit: 20 });
    expect(literal).toEqual([]);
  });

  it('summarises a fresh learner from the rollups, and returns null for nobody', async () => {
    const l = await learner();
    expect(await loadLearnerSummary(db, l.id)).toMatchObject({
      id: l.id,
      displayName: 'করিম',
      band: 'beginner',
      subLevel: 1,
      xp: 0,
      pearls: 0,
      lessonsCompleted: 0,
      openMistakes: 0,
      streakCurrent: 0,
      streakLastActiveDate: null,
      trees: 0,
      maturedWords: 0,
    });
    expect(await loadLearnerSummary(db, randomUUID())).toBeNull();
    await db.update(users).set({ status: 'suspended' }).where(eq(users.id, l.id));
    expect((await loadLearnerSummary(db, l.id))?.status).toBe('suspended');
  });
});
