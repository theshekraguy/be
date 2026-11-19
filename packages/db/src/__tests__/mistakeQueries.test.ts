import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { SEED_IDS, seedLearner, seedMvp } from '../seed/mvp.js';
import {
  findLearnerMistake,
  learnerMistakes,
  listOpenMistakes,
  listRetryMistakes,
  writeMistake,
  type MistakeDecision,
  type MistakeRowState,
  type MistakeWrite,
} from '../queries/mistakes.js';
import {
  seedReviewCard,
  seedReviewExercise,
  seedReviewSense,
  seedReviewSkill,
} from '../seed/review.js';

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

const GRADED = ['mcq_text', 'mcq_audio', 'match_pairs', 'tap_build', 'fill_blank'];

describeDb('mistake reads', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  const record = (userId: string, exerciseId: string, at: string): Promise<void> =>
    db.transaction((tx) =>
      writeMistake(tx as unknown as Database, userId, {
        exerciseId,
        skillId: null,
        wordId: null,
        givenAnswer: { kind: 'option', optionId: 'b' },
        correctAnswer: 'a',
        localDate: at.slice(0, 10),
        at,
        decide: () => ({ kind: 'record' as const }),
      }),
    );

  it('pages open mistakes newest first, and hides another learner and a resolved row', async () => {
    const userId = await seedLearner(db, randomUUID());
    const other = await seedLearner(db, randomUUID());
    const ids: string[] = [];
    for (let day = 1; day <= 5; day += 1) {
      const id = await seedReviewExercise(db, { type: 'mcq_text' });
      ids.push(id);
      await record(userId, id, `2026-11-0${day}T08:00:00.000Z`);
    }
    const resolved = await seedReviewExercise(db, { type: 'mcq_text' });
    await record(userId, resolved, '2026-11-06T08:00:00.000Z');
    await db.transaction((tx) =>
      writeMistake(tx as unknown as Database, userId, {
        exerciseId: resolved,
        skillId: null,
        wordId: null,
        givenAnswer: { kind: 'option', optionId: 'a' },
        correctAnswer: 'a',
        localDate: '2026-11-07',
        at: '2026-11-07T08:00:00.000Z',
        decide: () => ({ kind: 'credit', consecutiveCorrects: 2, resolve: true }),
      }),
    );
    await record(other, ids[0] ?? resolved, '2026-11-01T08:00:00.000Z');

    const newestFirst = [...ids].reverse();
    const page1 = await listOpenMistakes(db, { userId, limit: 2, after: null });
    expect(page1.map((r) => r.exerciseId)).toEqual(newestFirst.slice(0, 2));
    const cursor = page1[1];
    if (cursor === undefined) throw new Error('page was short');
    const page2 = await listOpenMistakes(db, {
      userId,
      limit: 2,
      after: { lastAt: cursor.lastAt, id: cursor.id },
    });
    expect(page2.map((r) => r.exerciseId)).toEqual(newestFirst.slice(2, 4));
    const cursor2 = page2[1];
    if (cursor2 === undefined) throw new Error('page was short');
    const page3 = await listOpenMistakes(db, {
      userId,
      limit: 2,
      after: { lastAt: cursor2.lastAt, id: cursor2.id },
    });
    expect(page3.map((r) => r.exerciseId)).toEqual(newestFirst.slice(4));
    expect(new Set([...page1, ...page2, ...page3].map((r) => r.exerciseId)).size).toBe(5);
    expect(page1[0]?.lastAt).toBe('2026-11-05T08:00:00.000Z');
    expect(page1[0]?.resolvedAt).toBeNull();

    const theirs = await listOpenMistakes(db, { userId: other, limit: 10, after: null });
    expect(theirs.map((r) => r.exerciseId)).toEqual([ids[0]]);
  });

  it('breaks a last_at tie on id without repeating a row', async () => {
    const userId = await seedLearner(db, randomUUID());
    const at = '2026-11-08T08:00:00.000Z';
    const a = await seedReviewExercise(db, { type: 'mcq_text' });
    const b = await seedReviewExercise(db, { type: 'mcq_text' });
    await record(userId, a, at);
    await record(userId, b, at);
    const first = await listOpenMistakes(db, { userId, limit: 1, after: null });
    const head = first[0];
    if (head === undefined) throw new Error('no row');
    const second = await listOpenMistakes(db, {
      userId,
      limit: 1,
      after: { lastAt: head.lastAt, id: head.id },
    });
    expect(new Set([head.exerciseId, second[0]?.exerciseId])).toEqual(new Set([a, b]));
  });

  it('serves the retry set oldest first, live and graded only, with the recognition card', async () => {
    const userId = await seedLearner(db, randomUUID());
    const { senseId } = await seedReviewSense(db);
    const early = await seedReviewExercise(db, { type: 'mcq_text', senseId });
    const late = await seedReviewExercise(db, { type: 'fill_blank', senseId });
    const draft = await seedReviewExercise(db, { type: 'mcq_text', status: 'draft' });
    const ungraded = await seedReviewExercise(db, { type: 'type_translate_en', senseId });
    await record(userId, late, '2026-11-12T08:00:00.000Z');
    await record(userId, early, '2026-11-10T08:00:00.000Z');
    await record(userId, draft, '2026-11-09T08:00:00.000Z');
    await record(userId, ungraded, '2026-11-08T08:00:00.000Z');
    const cardId = await seedReviewCard(db, {
      userId,
      wordSenseId: senseId,
      direction: 'recognition',
    });

    const rows = await listRetryMistakes(db, { userId, limit: 10, types: GRADED });
    expect(rows.map((r) => r.exerciseId)).toEqual([early, late]);
    expect(rows.every((r) => r.srsCardId === cardId)).toBe(true);

    const skillOnly = await seedReviewExercise(db, { type: 'mcq_audio', senseId: null });
    await record(userId, skillOnly, '2026-11-11T08:00:00.000Z');
    const noCard = await listRetryMistakes(db, { userId, limit: 10, types: GRADED });
    expect(noCard.find((r) => r.exerciseId === skillOnly)?.srsCardId).toBeNull();

    const skillId = await seedReviewSkill(db, SEED_IDS.course);
    const skillEx = await seedReviewExercise(db, {
      type: 'tap_build',
      senseId: null,
      skillId,
    });
    await record(userId, skillEx, '2026-11-13T08:00:00.000Z');
    const skillCard = await seedReviewCard(db, {
      userId,
      skillId,
      direction: 'recognition',
    });
    const withSkill = await listRetryMistakes(db, { userId, limit: 10, types: GRADED });
    expect(withSkill.find((r) => r.exerciseId === skillEx)?.srsCardId).toBe(skillCard);
  });

  it('findLearnerMistake is null for another learner and reports a resolved row', async () => {
    const userId = await seedLearner(db, randomUUID());
    const other = await seedLearner(db, randomUUID());
    const exerciseId = await seedReviewExercise(db, { type: 'mcq_text' });
    expect(await findLearnerMistake(db, userId, exerciseId)).toBeNull();
    await record(userId, exerciseId, '2026-11-15T08:00:00.000Z');
    expect(await findLearnerMistake(db, userId, exerciseId)).toEqual({
      consecutiveCorrects: 0,
      resolvedAt: null,
    });
    expect(await findLearnerMistake(db, other, exerciseId)).toBeNull();
    await db.transaction((tx) =>
      writeMistake(tx as unknown as Database, userId, {
        exerciseId,
        skillId: null,
        wordId: null,
        givenAnswer: { kind: 'option', optionId: 'a' },
        correctAnswer: 'a',
        localDate: '2026-11-17',
        at: '2026-11-17T08:00:00.000Z',
        decide: () => ({ kind: 'credit', consecutiveCorrects: 2, resolve: true }),
      }),
    );
    expect(await findLearnerMistake(db, userId, exerciseId)).toMatchObject({
      consecutiveCorrects: 2,
      resolvedAt: '2026-11-17T08:00:00.000Z',
    });
  });

  it('returns no retry rows when no type is gradeable', async () => {
    const userId = await seedLearner(db, randomUUID());
    expect(await listRetryMistakes(db, { userId, limit: 10, types: [] })).toEqual([]);
  });
});
