import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { SEED_IDS, seedLearner, seedMvp } from '../seed/mvp.js';
import {
  learnerMistakes,
  writeMistake,
  type MistakeDecision,
  type MistakeRowState,
  type MistakeWrite,
} from '../queries/mistakes.js';

/** The Mistake Ledger write against a REAL Postgres; skips loudly without one. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('mistakeQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

describeDb('writeMistake', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  const seen: (MistakeRowState | null)[] = [];
  const write = (
    userId: string,
    decision: MistakeDecision,
    localDate: string,
    given = 'b',
  ): Promise<void> => {
    const m: MistakeWrite = {
      exerciseId: SEED_IDS.exercise,
      skillId: null,
      wordId: null,
      givenAnswer: { kind: 'option', optionId: given },
      correctAnswer: 'a',
      localDate,
      at: `${localDate}T06:00:00.000Z`,
      decide: (prev) => {
        seen.push(prev);
        return decision;
      },
    };
    return db.transaction((tx) => writeMistake(tx as unknown as Database, userId, m));
  };

  it('opens a row on a record, and counts a repeat miss', async () => {
    const userId = await seedLearner(db, randomUUID());
    await write(userId, { kind: 'record' }, '2026-11-19');
    expect(seen.at(-1)).toBeNull();
    await write(userId, { kind: 'record' }, '2026-11-20', 'c');
    expect(seen.at(-1)).toEqual({
      consecutiveCorrects: 0,
      lastEventOn: '2026-11-19',
      resolved: false,
    });
    const [row] = await learnerMistakes(db, userId);
    expect(row).toMatchObject({
      occurrences: 2,
      givenAnswer: { kind: 'option', optionId: 'c' },
      lastEventOn: '2026-11-20',
      resolvedAt: null,
    });
  });

  it('credits, resolves, and reopens on a later miss', async () => {
    const userId = await seedLearner(db, randomUUID());
    await write(userId, { kind: 'record' }, '2026-11-19');
    await write(userId, { kind: 'credit', consecutiveCorrects: 1, resolve: false }, '2026-11-20');
    expect((await learnerMistakes(db, userId))[0]).toMatchObject({
      consecutiveCorrects: 1,
      lastEventOn: '2026-11-20',
      resolvedAt: null,
    });
    await write(userId, { kind: 'credit', consecutiveCorrects: 2, resolve: true }, '2026-11-21');
    const resolved = (await learnerMistakes(db, userId))[0];
    expect(resolved?.resolvedAt).not.toBeNull();
    await write(userId, { kind: 'none' }, '2026-11-22');
    expect(seen.at(-1)).toMatchObject({ resolved: true });

    await write(userId, { kind: 'record' }, '2026-11-23');
    expect((await learnerMistakes(db, userId))[0]).toMatchObject({
      occurrences: 2,
      consecutiveCorrects: 0,
      resolvedAt: null,
    });
  });

  it('writes nothing for none', async () => {
    const userId = await seedLearner(db, randomUUID());
    await write(userId, { kind: 'none' }, '2026-11-19');
    expect(await learnerMistakes(db, userId)).toEqual([]);
  });
});
