import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { seedLearner, seedMvp } from '../seed/mvp.js';
import { seedJournal } from '../seed/session.js';
import { listJournal, loadForest } from '../queries/forest.js';
import { CONTENT_LOCALE } from '../contentLocale.js';
import { treeWordJournal } from '../schema/gamification.js';
import { translations } from '../schema/translations.js';
import { eq } from 'drizzle-orm';

/** Forest reads against a REAL Postgres; skips loudly without one. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('forestQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

describeDb('forest queries', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  it('reads an empty forest for a learner with no tree', async () => {
    const userId = await seedLearner(db, randomUUID());
    expect(await loadForest(db, userId)).toEqual({
      trees: [],
      totalMaturedWords: 0,
      activeTreeId: null,
    });
  });

  it('reads the growing tree with ISO timestamps', async () => {
    const userId = await seedLearner(db, randomUUID());
    const { treeId } = await seedJournal(db, userId, 1);
    const f = await loadForest(db, userId);
    expect(f.activeTreeId).toBe(treeId);
    expect(f.trees[0]).toMatchObject({ id: treeId, sealed: false, completedAt: null });
    expect(f.trees[0]?.startedAt).toMatch(/T.*Z$/);
  });

  it('pages the journal newest first and continues strictly after the cursor', async () => {
    const userId = await seedLearner(db, randomUUID());
    const { treeId, wordIds } = await seedJournal(db, userId, 3);
    const first = await listJournal(db, { userId, treeId, limit: 2, after: null });
    expect(first?.map((r) => r.wordId)).toEqual([wordIds[2], wordIds[1]]);
    const last = first?.[1];
    if (last === undefined) throw new Error('no second row');
    const next = await listJournal(db, {
      userId,
      treeId,
      limit: 2,
      after: { maturedAt: last.maturedAt, wordId: last.wordId },
    });
    expect(next?.map((r) => r.wordId)).toEqual([wordIds[0]]);
    expect(next?.[0]?.cardState).toBeNull();
  });

  it('shows the Bangla gloss written under the content locale (bn-BD)', async () => {
    const userId = await seedLearner(db, randomUUID());
    const { treeId } = await seedJournal(db, userId, 1);
    const [row] = await db
      .select({ senseId: treeWordJournal.senseId })
      .from(treeWordJournal)
      .where(eq(treeWordJournal.treeId, treeId));
    if (row?.senseId == null) throw new Error('no journal sense');
    await db.insert(translations).values({
      entityType: 'word_sense',
      entityId: row.senseId,
      locale: CONTENT_LOCALE.bn,
      field: 'gloss',
      value: 'নদী',
    });
    const page = await listJournal(db, { userId, treeId, limit: 5, after: null });
    expect(page?.[0]?.glossBn).toBe('নদী');
  });

  it("returns null for a tree that is not the learner's", async () => {
    const owner = await seedLearner(db, randomUUID());
    const { treeId } = await seedJournal(db, owner, 1);
    const other = await seedLearner(db, randomUUID());
    expect(await listJournal(db, { userId: other, treeId, limit: 5, after: null })).toBeNull();
  });
});
