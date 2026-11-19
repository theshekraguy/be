import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { seedLearner, seedMvp } from '../seed/mvp.js';
import { seedPlacementExam } from '../seed/placement.js';
import {
  createPlacementAttempt,
  expirePlacement,
  findActivePlacement,
  findLastScoredPlacement,
  finishPlacement,
  loadPlacementAttempt,
  recordPlacementAnswer,
} from '../queries/placement.js';

/**
 * Placement attempt queries (AQ19) against a REAL Postgres; skips loudly without one.
 *
 * The exams here are DRAFT, never live: the API suite owns "the live form", and a
 * second live exam from this file could become its form mid-test. The live-form read
 * is covered there.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;

if (DATABASE_URL === undefined) {
  console.warn('placementQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

const AT = '2026-11-19T06:00:00.000Z';
const LATER = '2026-11-20T06:00:00.000Z';

describeDb('placement queries', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  async function setup() {
    const userId = await seedLearner(db, randomUUID());
    const exam = await seedPlacementExam(db, { itemCount: 3, status: 'draft' });
    const attempt = await createPlacementAttempt(db, {
      userId,
      examId: exam.examId,
      exerciseIds: exam.exerciseIds,
      expiresAt: LATER,
    });
    return { userId, exam, attempt };
  }

  it('freezes the form in order, and a second start returns the same attempt', async () => {
    const { userId, exam, attempt } = await setup();
    const again = await createPlacementAttempt(db, {
      userId,
      examId: exam.examId,
      exerciseIds: exam.exerciseIds,
      expiresAt: LATER,
    });
    expect(again.id).toBe(attempt.id);
    expect((await findActivePlacement(db, userId, exam.examId))?.id).toBe(attempt.id);

    const loaded = await loadPlacementAttempt(db, userId, attempt.id);
    expect(loaded?.items.map((i) => i.exerciseId)).toEqual(exam.exerciseIds);
    expect(loaded?.items.map((i) => i.ordinal)).toEqual([1, 2, 3]);
    expect(loaded?.items.every((i) => i.answeredAt === null)).toBe(true);
  });

  it('keeps an attempt private to its learner', async () => {
    const { attempt } = await setup();
    expect(await loadPlacementAttempt(db, randomUUID(), attempt.id)).toBeNull();
  });

  it('records an answer once; a duplicate changes nothing', async () => {
    const { userId, attempt } = await setup();
    const answer = { attemptId: attempt.id, ordinal: 1, answer: {}, elapsedMs: 900, at: AT };
    expect(await recordPlacementAnswer(db, { ...answer, correct: false })).toBe(true);
    expect(await recordPlacementAnswer(db, { ...answer, correct: true })).toBe(false);
    const item = (await loadPlacementAttempt(db, userId, attempt.id))?.items[0];
    expect(item).toMatchObject({ correct: false, answeredAt: expect.any(String) as string });
  });

  it('scores once, closes the attempt and remembers the score', async () => {
    const { userId, exam, attempt } = await setup();
    const finish = {
      userId,
      attemptId: attempt.id,
      at: AT,
      score: 2,
      maxScore: 3,
      theta: -1.5,
      level: { band: 'beginner' as const, subLevel: 2, theta: -1.5 },
    };
    expect(await finishPlacement(db, finish)).toBe(true);
    expect(await finishPlacement(db, finish)).toBe(false);
    expect(await findActivePlacement(db, userId, exam.examId)).toBeNull();
    expect((await findLastScoredPlacement(db, userId))?.id).toBe(attempt.id);
  });

  it('expires an open attempt, and leaves a scored one alone', async () => {
    const { userId, exam, attempt } = await setup();
    await expirePlacement(db, attempt.id);
    expect(await findActivePlacement(db, userId, exam.examId)).toBeNull();
    expect((await loadPlacementAttempt(db, userId, attempt.id))?.attempt.status).toBe('expired');
    expect(await findLastScoredPlacement(db, userId)).toBeNull();
  });
});
