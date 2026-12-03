import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createDb,
  loadForest,
  schema,
  seedLearner,
  seedMvp,
  seedStreak,
  type Database,
} from '@boro/db';
import { addDays } from '@boro/learning-engine';
import { refreshTreeVigour } from '../modules/jobs/treeWilt.js';

/**
 * The `tree-wilt` job (`07 §13.3`, `24 §5` P92) against a real Postgres: vigour replayed
 * from the streak ledger, the learner's own day, freezes, a return after months away,
 * every tree of the forest together, a re-run changing nothing, and GP and stage untouched.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('tree-wilt.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

/** 08:00 in Dhaka on the 31st; 21:00 on the 30th at UTC−5. */
const NOW = Date.parse('2026-12-31T02:00:00.000Z');
const DHAKA = 360;

describeDb('tree-wilt job', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  /** A learner with trees, an XP event in `tz`, and `extended` days. */
  async function learner(o: {
    readonly tz: number;
    readonly activeDays: readonly string[];
    readonly frozenOn?: readonly string[];
    readonly freezesHeld?: number;
    readonly trees?: number;
    readonly vigour?: number;
  }): Promise<string> {
    const id = await seedLearner(db, randomUUID());
    const last = [...o.activeDays].sort().at(-1) as string;
    await seedStreak(db, id, {
      currentLength: 1,
      longestLength: 1,
      lastActiveDate: last,
      freezesHeld: o.freezesHeld ?? 0,
    });
    await db.insert(schema.xpEvents).values({
      userId: id,
      amount: 10,
      source: 'lesson',
      localDate: last,
      tzOffsetMinutes: o.tz,
    });
    await db.insert(schema.streakEvents).values([
      ...o.activeDays.map((d) => ({
        userId: id,
        kind: 'extended',
        localDate: d,
        lengthAfter: 1,
      })),
      ...(o.frozenOn ?? []).map((d) => ({
        userId: id,
        kind: 'frozen',
        localDate: d,
        lengthAfter: 1,
      })),
    ]);
    const n = o.trees ?? 1;
    await db.insert(schema.trees).values(
      Array.from({ length: n }, (_, i) => ({
        userId: id,
        species: 'hijol' as const,
        ordinal: i + 1,
        gp: 700,
        stage: 3,
        vigour: o.vigour ?? 100,
        sealed: i < n - 1,
      })),
    );
    return id;
  }

  async function treesOf(id: string) {
    const { trees } = await loadForest(db, id);
    return trees.map(({ vigour, gp, stage }) => ({ vigour, gp, stage }));
  }

  it('wilts a learner four days away to 60, on every tree, and leaves GP and stage alone', async () => {
    const id = await learner({
      tz: DHAKA,
      activeDays: ['2026-12-24', '2026-12-25', '2026-12-26'],
      trees: 2,
    });
    await refreshTreeVigour(db, NOW);
    expect(await treesOf(id)).toEqual([
      { vigour: 60, gp: 700, stage: 3 },
      { vigour: 60, gp: 700, stage: 3 },
    ]);
  });

  it("counts days in the learner's own zone, not Dhaka's", async () => {
    // At UTC−5 it is still the 30th: the 29th was active and today is not over.
    const west = await learner({ tz: -300, activeDays: ['2026-12-29'] });
    const dhaka = await learner({ tz: DHAKA, activeDays: ['2026-12-29'] });
    await refreshTreeVigour(db, NOW);
    expect((await treesOf(west))[0]?.vigour).toBe(100);
    expect((await treesOf(dhaka))[0]?.vigour).toBe(95);
  });

  it('does not wilt a day a freeze covered, used or still held', async () => {
    // Used: away on the 28th, back on the 29th with a `frozen` event, away again today.
    const used = await learner({
      tz: DHAKA,
      activeDays: ['2026-12-27', '2026-12-29', '2026-12-30'],
      frozenOn: ['2026-12-29'],
    });
    // Held: last active the 29th, the 30th missed, one freeze in hand.
    const held = await learner({ tz: DHAKA, activeDays: ['2026-12-29'], freezesHeld: 1 });
    await refreshTreeVigour(db, NOW);
    expect((await treesOf(used))[0]?.vigour).toBe(100);
    expect((await treesOf(held))[0]?.vigour).toBe(100);
  });

  it('gives one day of recovery to a learner back today after months away', async () => {
    const id = await learner({
      tz: DHAKA,
      activeDays: [addDays('2026-12-31', -90), '2026-12-31'],
      vigour: 40,
    });
    await refreshTreeVigour(db, NOW);
    expect((await treesOf(id))[0]?.vigour).toBe(50);
  });

  it('writes the same values on a re-run', async () => {
    const ids = [
      await learner({ tz: DHAKA, activeDays: ['2026-12-20'] }),
      await learner({ tz: DHAKA, activeDays: ['2026-12-30'] }),
    ];
    await refreshTreeVigour(db, NOW);
    const read = async () => (await Promise.all(ids.map(treesOf))).map((trees) => trees[0]?.vigour);
    const first = await read();
    await refreshTreeVigour(db, NOW);
    expect(await read()).toEqual(first);
    // Ten complete days away (the 21st to the 30th) is the 8–14 step; yesterday's learner is full.
    expect(first).toEqual([45, 100]);
  });
});
