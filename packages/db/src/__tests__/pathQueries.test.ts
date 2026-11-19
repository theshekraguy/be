import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { SEED_IDS, seedLearner, seedMvp } from '../seed/mvp.js';
import { seedLessonCompleted, seedTitle } from '../seed/session.js';
import { loadPath } from '../queries/path.js';

/** The unit map read against a REAL Postgres; skips loudly without one. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('pathQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

describeDb('loadPath', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  it('groups live lessons under their unit in teaching order with completion counts', async () => {
    const userId = await seedLearner(db, randomUUID());
    await seedLessonCompleted(db, userId, SEED_IDS.lesson);
    const { units } = await loadPath(db, userId);
    const unit = units.find((u) => u.id === SEED_IDS.unit);
    expect(unit).toBeDefined();
    const ordinals = unit?.lessons.map((l) => l.ordinal) ?? [];
    expect(ordinals).toEqual([...ordinals].sort((a, b) => a - b));
    expect(unit?.lessons.find((l) => l.id === SEED_IDS.lesson)?.timesCompleted).toBe(1);
  });

  it('reads both title languages in one pass', async () => {
    const userId = await seedLearner(db, randomUUID());
    await seedTitle(db, 'lesson', SEED_IDS.lesson, { bn: 'দরদাম', en: 'Bargaining' });
    const { titles } = await loadPath(db, userId);
    expect(titles.get(SEED_IDS.lesson)).toEqual({ bn: 'দরদাম', en: 'Bargaining' });
  });
});
