import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { SEED_IDS, seedLearner, seedMvp } from '../seed/mvp.js';
import { findOrCreateCard } from '../queries/learn.js';
import { exportLearnerData } from '../queries/export.js';

/** `exportLearnerData` against a REAL Postgres; skips loudly without one. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('exportQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

describeDb('export queries — T-058', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  it('returns null for a learner that does not exist', async () => {
    expect(await exportLearnerData(db, randomUUID())).toBeNull();
  });

  it('exports zeros and empty lists for a learner who has done nothing', async () => {
    const userId = await seedLearner(db, randomUUID());
    const data = await exportLearnerData(db, userId);
    expect(data).toMatchObject({
      totalXp: 0,
      pearls: 0,
      streak: { current: 0, longest: 0 },
      lessons: [],
      trees: [],
      achievements: [],
      srsCards: [],
      wordJournal: [],
    });
    expect(data?.account.id).toBe(userId);
    expect(data?.account.createdAt).toMatch(/T.*Z$/);
  });

  it('exports a card with its lemma and ISO timestamps', async () => {
    const userId = await seedLearner(db, randomUUID());
    await findOrCreateCard(
      db,
      {
        userId,
        targetType: 'word_sense',
        wordSenseId: SEED_IDS.sense,
        skillId: null,
        direction: 'recognition',
      },
      '2026-11-18T10:00:00.000Z',
    );
    const data = await exportLearnerData(db, userId);
    expect(data?.srsCards).toHaveLength(1);
    expect(data?.srsCards[0]).toMatchObject({ lemma: 'hilsa', direction: 'recognition' });
    const due = data?.srsCards[0]?.due;
    expect(due === null || /T.*Z$/.test(due ?? '')).toBe(true);
  });
});
