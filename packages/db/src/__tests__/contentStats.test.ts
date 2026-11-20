import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createDb, type Database } from '../client.js';
import { SEED_IDS, seedLearner, seedMvp } from '../seed/mvp.js';
import { seedLiveLesson } from '../seed/session.js';
import { findOrCreateCard, recordReview } from '../queries/learn.js';
import { refreshExerciseQuality } from '../queries/contentStats.js';
import { exercises } from '../schema/curriculum.js';

/** The nightly exercise-quality refresh (`06 §13`) against a REAL Postgres. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('contentStats.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

const AT = '2026-11-19T06:00:00.000Z';

describeDb('exercise quality refresh', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  /** One learner's review of `exerciseId` with `rating` and `elapsedMs`. */
  async function review(exerciseId: string, rating: number, elapsedMs: number): Promise<void> {
    const userId = await seedLearner(db, randomUUID());
    const card = await findOrCreateCard(
      db,
      {
        userId,
        targetType: 'word_sense',
        wordSenseId: SEED_IDS.sense,
        skillId: null,
        direction: 'recognition',
      },
      AT,
    );
    await recordReview(
      db,
      {
        cardId: card.id,
        userId,
        rating,
        stateBefore: card.state,
        stabilityBefore: card.stability,
        difficultyBefore: card.difficulty,
        stabilityAfter: 2,
        difficultyAfter: 5,
        elapsedDays: 0,
        scheduledDays: 1,
        dueAfter: AT,
        elapsedMs,
        exerciseId,
        sessionId: null,
        reviewedAt: AT,
        idempotencyKey: null,
      },
      {
        state: 'learning',
        stability: 2,
        difficulty: 5,
        dueAt: AT,
        lastReviewAt: AT,
        reps: 1,
        lapses: 0,
        elapsedDays: 0,
        scheduledDays: 1,
        learningSteps: 0,
        maturedNow: false,
      },
    );
  }

  const statsOf = async (id: string) =>
    (
      await db
        .select({
          attempts: exercises.attemptsCount,
          correctRate: exercises.correctRate,
          medianMs: exercises.medianElapsedMs,
          abandonRate: exercises.abandonRate,
        })
        .from(exercises)
        .where(eq(exercises.id, id))
    )[0];

  it('stores attempts, the share answered right (AGAIN is wrong) and the median time', async () => {
    const { exerciseIds } = await seedLiveLesson(db, { unitId: SEED_IDS.unit, exerciseCount: 1 });
    const id = exerciseIds[0] as string;
    await review(id, 3, 1000);
    await review(id, 1, 2000);
    await review(id, 4, 3000);

    expect(await refreshExerciseQuality(db)).toBeGreaterThan(0);
    const s = await statsOf(id);
    expect(s?.attempts).toBe(3);
    expect(s?.correctRate).toBeCloseTo(2 / 3, 5);
    expect(s?.medianMs).toBe(2000);
    expect(s?.abandonRate).toBeNull();
  });

  it('is idempotent: a second run over the same ledger writes the same numbers', async () => {
    const { exerciseIds } = await seedLiveLesson(db, { unitId: SEED_IDS.unit, exerciseCount: 1 });
    const id = exerciseIds[0] as string;
    await review(id, 3, 500);
    await refreshExerciseQuality(db);
    const once = await statsOf(id);
    await refreshExerciseQuality(db);
    expect(await statsOf(id)).toEqual(once);
    expect(once).toMatchObject({ attempts: 1, correctRate: 1, medianMs: 500 });
  });

  it('leaves an exercise nobody has answered at its defaults', async () => {
    const { exerciseIds } = await seedLiveLesson(db, { unitId: SEED_IDS.unit, exerciseCount: 1 });
    await refreshExerciseQuality(db);
    expect(await statsOf(exerciseIds[0] as string)).toMatchObject({
      attempts: 0,
      correctRate: null,
      medianMs: null,
    });
  });
});
