/**
 * The nightly `exercise-quality-refresh` job's write — `06 §13`, `09 §5.2`, T-072. Ring 3.
 *
 * Recomputes, from the review ledger, each exercise's attempt count, share of correct
 * answers and median time on item, and stores them on `exercises` — the columns the
 * content quality dashboard and the adaptive engine read. Idempotent: a re-run over the
 * same ledger writes the same numbers. `srs_reviews` is append-only and is only READ.
 *
 * `abandon_rate` stays null: no per-item abandonment is recorded in v0.1 (`24 §5`).
 */
import { eq, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { exercises } from '../schema/curriculum.js';
import { srsReviews } from '../schema/learning.js';

/** Returns how many exercises were updated. */
export async function refreshExerciseQuality(db: Database): Promise<number> {
  // One pass over the ledger, grouped by item. FSRS rating 1 (AGAIN) is a wrong answer.
  // The `s_` aliases keep the CTE's columns apart from `exercises`' own in UPDATE … FROM.
  const stats = db.$with('stats').as(
    db
      .select({
        exerciseId: sql<string>`${srsReviews.exerciseId}`.as('s_exercise_id'),
        attempts: sql<number>`count(*)::int`.as('s_attempts'),
        correctRate: sql<number>`avg((${srsReviews.rating} > 1)::int)::real`.as('s_correct_rate'),
        medianMs: sql<
          number | null
        >`(percentile_cont(0.5) within group (order by ${srsReviews.elapsedMs}))::int`.as(
          's_median_ms',
        ),
      })
      .from(srsReviews)
      .where(sql`${srsReviews.exerciseId} is not null`)
      .groupBy(srsReviews.exerciseId),
  );
  const updated = await db
    .with(stats)
    .update(exercises)
    .set({
      attemptsCount: sql`${stats.attempts}`,
      correctRate: sql`${stats.correctRate}`,
      medianElapsedMs: sql`${stats.medianMs}`,
    })
    .from(stats)
    .where(eq(exercises.id, stats.exerciseId))
    .returning({ id: exercises.id });
  return updated.length;
}
