import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { seedLearner, seedMvp } from '../seed/mvp.js';
import { learnerRewardTotals } from '../queries/completion.js';
import {
  achievementSnapshot,
  listAchievements,
  unlockAchievements,
  type UnlockArgs,
} from '../queries/achievements.js';

/** Achievements against a REAL Postgres (migration 0010); skips loudly without one. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('achievementQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

describeDb('achievement queries', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  const args = (userId: string, decide: UnlockArgs['decide']): UnlockArgs => ({
    userId,
    at: '2026-11-18T10:00:00.000Z',
    localDate: '2026-11-18',
    newTreeSpecies: 'hijol',
    defaultGoalXp: 50,
    decide,
  });

  it('lists the 20 v0.1 achievements with their criteria, locked for a new learner', async () => {
    const userId = await seedLearner(db, randomUUID());
    const rows = await listAchievements(db, userId);
    expect(rows).toHaveLength(20);
    expect(rows[0]).toMatchObject({
      slug: 'first-catch',
      metric: 'lessons_completed',
      threshold: 1,
      rewardPearls: 10,
      unlockedAt: null,
    });
    expect(rows.find((r) => r.slug === 'streak-7')?.rewardPearls).toBe(0);
  });

  it('reads an all-zero snapshot for a learner who has done nothing', async () => {
    const userId = await seedLearner(db, randomUUID());
    const snap = await achievementSnapshot(db, userId);
    expect(Object.values(snap).every((v) => v === 0)).toBe(true);
    expect(Object.keys(snap)).toHaveLength(13);
  });

  it('records an unlock and pays its pearls once, even when asked to unlock it again', async () => {
    const userId = await seedLearner(db, randomUUID());
    const first = (await listAchievements(db, userId))[0];
    if (first === undefined) throw new Error('no achievements seeded');

    const unlocked = await unlockAchievements(
      db,
      args(userId, () => [first.id]),
    );
    expect(unlocked).toEqual([first.id]);
    expect((await learnerRewardTotals(db, userId)).walletPearls).toBe(10);

    // A racing second run that still proposes it: nothing inserted, nothing paid.
    const again = await unlockAchievements(
      db,
      args(userId, () => [first.id]),
    );
    expect(again).toEqual([]);
    const totals = await learnerRewardTotals(db, userId);
    expect(totals.walletPearls).toBe(10);
    expect(totals.pearlTransactions).toBe(10);

    const listed = await listAchievements(db, userId);
    expect(listed[0]?.unlockedAt).not.toBeNull();
  });

  it('pays nothing for an achievement whose reward is 0 (PEARLS pays the event)', async () => {
    const userId = await seedLearner(db, randomUUID());
    const streak7 = (await listAchievements(db, userId)).find((r) => r.slug === 'streak-7');
    if (streak7 === undefined) throw new Error('streak-7 missing');
    expect(
      await unlockAchievements(
        db,
        args(userId, () => [streak7.id]),
      ),
    ).toEqual([streak7.id]);
    expect((await learnerRewardTotals(db, userId)).walletPearls).toBe(0);
  });

  it('does nothing when the engine unlocks nothing', async () => {
    const userId = await seedLearner(db, randomUUID());
    expect(
      await unlockAchievements(
        db,
        args(userId, () => []),
      ),
    ).toEqual([]);
  });
});
