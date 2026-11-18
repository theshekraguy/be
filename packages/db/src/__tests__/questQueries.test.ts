import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { SEED_QUESTS, seedLearner, seedMvp, seedQuestFixtures } from '../seed/mvp.js';
import { assignDailyQuests, markQuestsComplete, type DrawContext } from '../queries/quests.js';

/** `assignDailyQuests` against a REAL Postgres; skips loudly without one. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('questQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

const TRACKED = ['lessons', 'xp', 'reviews', 'perfect_lesson'];

describeDb('quest queries', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
    await seedQuestFixtures(db);
  }, 60_000);

  it('offers only titled quests on tracked metrics to the draw (I1, GQ20)', async () => {
    const userId = await seedLearner(db, randomUUID());
    let seen: DrawContext | null = null;
    await assignDailyQuests(db, {
      userId,
      localDate: '2026-11-18',
      weekAgo: '2026-11-11',
      tracked: TRACKED,
      draw: (ctx) => {
        seen = ctx;
        return ctx.pool.map((q) => q.id);
      },
    });
    const ids = (seen as DrawContext | null)?.pool.map((q) => q.id) ?? [];
    expect(ids).toContain(SEED_QUESTS.lessons);
    expect(ids).not.toContain(SEED_QUESTS.untitled);

    const narrow = await assignDailyQuests(db, {
      userId: await seedLearner(db, randomUUID()),
      localDate: '2026-11-18',
      weekAgo: '2026-11-11',
      tracked: ['perfect_lesson'],
      draw: (ctx) => ctx.pool.map((q) => q.id),
    });
    expect(narrow.map((q) => q.questId)).toEqual([SEED_QUESTS.perfect]);
  });

  it('assigns once per day: a second call does not draw again', async () => {
    const userId = await seedLearner(db, randomUUID());
    let draws = 0;
    const args = {
      userId,
      localDate: '2026-11-18',
      weekAgo: '2026-11-11',
      tracked: TRACKED,
      draw: (ctx: DrawContext) => {
        draws += 1;
        return [ctx.pool[0]?.id ?? ''];
      },
    };
    const first = await assignDailyQuests(db, args);
    const second = await assignDailyQuests(db, args);
    expect(draws).toBe(1);
    expect(second).toEqual(first);
    expect(first[0]?.title.bn.length).toBeGreaterThan(0);
  });

  it('reports a quest left incomplete on two days of the last seven as failed twice', async () => {
    const userId = await seedLearner(db, randomUUID());
    const only = (date: string) =>
      assignDailyQuests(db, {
        userId,
        localDate: date,
        weekAgo: '2026-11-01',
        tracked: TRACKED,
        draw: () => [SEED_QUESTS.xp],
      });
    await only('2026-11-10');
    await only('2026-11-11');
    const done = await only('2026-11-12');
    await markQuestsComplete(db, userId, '2026-11-12', [done[0]?.id ?? ''], '2026-11-12T10:00:00Z');

    let failed: readonly string[] = [];
    await assignDailyQuests(db, {
      userId,
      localDate: '2026-11-13',
      weekAgo: '2026-11-06',
      tracked: TRACKED,
      draw: (ctx) => {
        failed = ctx.failedTwiceIds;
        return [];
      },
    });
    expect(failed).toEqual([SEED_QUESTS.xp]);
  });
});
