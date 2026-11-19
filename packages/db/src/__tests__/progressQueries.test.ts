import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { seedLearner, seedMvp } from '../seed/mvp.js';
import { seedStreak } from '../seed/session.js';
import { loadProgress } from '../queries/progress.js';

/** The home screen's progress read against a REAL Postgres; skips loudly without one. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('progressQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

describeDb('loadProgress', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  const args = (userId: string) => ({
    userId,
    localDate: '2026-11-19',
    nowIso: '2026-11-19T06:00:00.000Z',
  });

  it('reads zeros and no streak for a learner who has done nothing', async () => {
    const userId = await seedLearner(db, randomUUID());
    const p = await loadProgress(db, args(userId));
    expect(p.today).toMatchObject({ xp: 0, goalMet: false, lessons: 0, reviews: 0 });
    expect(p.streak).toBeNull();
    expect(p).toMatchObject({ pearls: 0, totalXp: 0, dueReviews: 0 });
  });

  it('reads the stored streak as stored — the live length is the engine’s job', async () => {
    const userId = await seedLearner(db, randomUUID());
    await seedStreak(db, userId, {
      currentLength: 7,
      longestLength: 9,
      lastActiveDate: '2026-11-10',
      freezesHeld: 1,
    });
    const p = await loadProgress(db, args(userId));
    expect(p.streak).toMatchObject({
      currentLength: 7,
      longestLength: 9,
      lastActiveDate: '2026-11-10',
      freezesHeld: 1,
      repairAvailableUntil: null,
    });
  });
});
