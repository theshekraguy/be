/**
 * Reads for `POST /v1/review/cards/{id}/grade` — ring 3. The write is
 * `gradeReviewCard` in `completion.ts`, beside the other reward paths.
 */
import { and, eq } from 'drizzle-orm';
import type { Database } from '../client.js';
import { exercises } from '../schema/curriculum.js';
import { srsCards } from '../schema/learning.js';
import type { CardRow } from './learn.js';

export interface GradableCard extends CardRow {
  readonly direction: 'recognition' | 'listening' | 'production' | 'speaking';
  readonly wordSenseId: string | null;
  readonly skillId: string | null;
}

/** The learner's own card, or null — another learner's card is indistinguishable from none. */
export async function findLearnerCard(
  db: Database,
  userId: string,
  cardId: string,
): Promise<GradableCard | null> {
  const rows = await db
    .select({
      id: srsCards.id,
      state: srsCards.state,
      stability: srsCards.stability,
      difficulty: srsCards.difficulty,
      dueAt: srsCards.dueAt,
      lastReviewAt: srsCards.lastReviewAt,
      reps: srsCards.reps,
      lapses: srsCards.lapses,
      elapsedDays: srsCards.elapsedDays,
      scheduledDays: srsCards.scheduledDays,
      learningSteps: srsCards.learningSteps,
      maturedAt: srsCards.maturedAt,
      direction: srsCards.direction,
      wordSenseId: srsCards.wordSenseId,
      skillId: srsCards.skillId,
    })
    .from(srsCards)
    .where(and(eq(srsCards.id, cardId), eq(srsCards.userId, userId)))
    .limit(1);
  return (rows[0] as GradableCard | undefined) ?? null;
}

export interface GradableExercise {
  readonly id: string;
  readonly type: string;
  readonly payload: unknown;
  readonly answerKey: unknown;
  readonly senseId: string | null;
  readonly skillId: string | null;
  readonly wordId: string | null;
  readonly medianElapsedMs: number | null;
}

/** A live exercise, with the answer key — server-side only, never serialised. */
export async function findLiveExercise(
  db: Database,
  exerciseId: string,
): Promise<GradableExercise | null> {
  const rows = await db
    .select({
      id: exercises.id,
      type: exercises.type,
      payload: exercises.payload,
      answerKey: exercises.answerKey,
      senseId: exercises.senseId,
      skillId: exercises.skillId,
      wordId: exercises.wordId,
      medianElapsedMs: exercises.medianElapsedMs,
    })
    .from(exercises)
    .where(and(eq(exercises.id, exerciseId), eq(exercises.status, 'live')))
    .limit(1);
  return rows[0] ?? null;
}
