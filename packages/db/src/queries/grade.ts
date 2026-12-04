/**
 * Reads for `POST /v1/review/cards/{id}/grade` — ring 3. The write is
 * `gradeReviewCard` in `completion.ts`, beside the other reward paths.
 */
import { and, asc, eq } from 'drizzle-orm';
import type { Database } from '../client.js';
import { exercises } from '../schema/curriculum.js';
import { srsCards, srsReviews } from '../schema/learning.js';
import type { CardRow } from './learn.js';

export interface GradableCard extends CardRow {
  readonly direction: 'recognition' | 'listening' | 'production' | 'speaking';
  readonly wordSenseId: string | null;
  readonly skillId: string | null;
}

const GRADABLE_COLUMNS = {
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
};

/** The learner's own card, or null — another learner's card is indistinguishable from none. */
export async function findLearnerCard(
  db: Database,
  userId: string,
  cardId: string,
): Promise<GradableCard | null> {
  const rows = await db
    .select(GRADABLE_COLUMNS)
    .from(srsCards)
    .where(and(eq(srsCards.id, cardId), eq(srsCards.userId, userId)))
    .limit(1);
  return (rows[0] as GradableCard | undefined) ?? null;
}

/**
 * The learner's card for a word sense in one direction, or null when the sense has
 * never been met that way. `POST /v1/review/senses/{senseId}/grade` (P114) reads it
 * to decide between introducing the sense and grading the card it already has.
 * Served by `srs_cards_unique_ws (user_id, word_sense_id, direction)`.
 */
export async function findSenseCard(
  db: Database,
  userId: string,
  senseId: string,
  direction: GradableCard['direction'],
): Promise<GradableCard | null> {
  const rows = await db
    .select(GRADABLE_COLUMNS)
    .from(srsCards)
    .where(
      and(
        eq(srsCards.userId, userId),
        eq(srsCards.targetType, 'word_sense'),
        eq(srsCards.wordSenseId, senseId),
        eq(srsCards.direction, direction),
      ),
    )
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

export interface CardReviewLog {
  /** `srs_cards.created_at`: where a replay of the log starts (`newCard`). */
  readonly createdAt: string;
  readonly reviews: readonly {
    readonly id: string;
    readonly rating: number;
    readonly reviewedAt: string;
    readonly dueAfter: string | null;
  }[];
}

/**
 * A card's whole review log, oldest first — what `05 §8.3` replays when a review
 * arrives after later ones (T-032b). Served by `srs_reviews_card_idx`
 * (`card_id, reviewed_at`); a card has tens of reviews, not thousands.
 */
export async function loadCardReviewLog(
  db: Database,
  userId: string,
  cardId: string,
): Promise<CardReviewLog | null> {
  const [card] = await db
    .select({ createdAt: srsCards.createdAt })
    .from(srsCards)
    .where(and(eq(srsCards.id, cardId), eq(srsCards.userId, userId)));
  if (card === undefined) return null;
  const reviews = await db
    .select({
      id: srsReviews.id,
      rating: srsReviews.rating,
      reviewedAt: srsReviews.reviewedAt,
      dueAfter: srsReviews.dueAfter,
    })
    .from(srsReviews)
    .where(eq(srsReviews.cardId, cardId))
    .orderBy(asc(srsReviews.reviewedAt), asc(srsReviews.id));
  return { createdAt: card.createdAt, reviews };
}
