import {
  C,
  INTRO_TYPES_RECOGNITION,
  REVIEW_TYPES_LEARNING,
  REVIEW_TYPES_MATURE,
  REVIEW_TYPES_YOUNG_EXTRA,
} from '../constants.js';
import type { CardState } from '../srs/types.js';

/**
 * Which exercise types a review of this card may show — `02 §6.4`.
 *
 * The fade is a product requirement: Bangla scaffolding comes off as the card
 * matures, and the exercise types are how that happens. `new` is not queued here
 * (a first encounter is a lesson). `suspended` is a leech, re-taught from the
 * Mistake Ledger, not from this queue.
 *
 * `scheduledDays` is only read for `review`. A `learning` card with a long
 * interval is still on the learning set — maturity is a property of `review`.
 */

const REVIEW_TYPES_YOUNG: readonly string[] = [
  ...REVIEW_TYPES_LEARNING,
  ...REVIEW_TYPES_YOUNG_EXTRA,
];

export function allowedReviewExerciseTypes(
  state: CardState,
  scheduledDays: number,
): readonly string[] {
  if (state === 'learning' || state === 'relearning') return REVIEW_TYPES_LEARNING;
  if (state !== 'review') return [];
  if (scheduledDays < C.srs.maturityDays) return REVIEW_TYPES_YOUNG;
  return REVIEW_TYPES_MATURE;
}

/** The minimum a candidate needs. The caller keeps the rest of the row. */
export interface ReviewExerciseCandidate {
  readonly id: string;
  readonly type: string;
}

/**
 * Picks the exercise for this review.
 *
 * Among candidates whose type is allowed, order is the type list above, then `id`,
 * and the index is `reps % n` so the same card rotates as it is reviewed again.
 * No clock and no randomness: the device and the server must agree (`CLAUDE.md §3.2`).
 *
 * Returns null when there is nothing to show. An empty allowed list (`new`,
 * `suspended`) does not fall through to "any type" — those cards are not reviewed
 * here.
 */
export function pickReviewExercise<T extends ReviewExerciseCandidate>(
  candidates: readonly T[],
  allowedTypes: readonly string[],
  reps: number,
): T | null {
  if (candidates.length === 0 || allowedTypes.length === 0) return null;

  const allowed = new Set(allowedTypes);
  const matching = candidates.filter((c) => allowed.has(c.type));
  let pool: readonly T[];
  if (matching.length > 0) {
    pool = matching;
  } else {
    // CQ6 (`02 §17`) placed the four types that used to miss the fade list.
    // A card that still has none of the allowed types falls back to any live
    // exercise, so the review is not empty.
    pool = candidates;
  }

  const ordered = [...pool].sort((a, b) => compareCandidates(a, b, allowedTypes));
  const picked = ordered[reps % ordered.length];
  // `reps % length` is in range. The guard is `noUncheckedIndexedAccess`.
  if (picked === undefined) return null;
  return picked;
}

/** Whether an exercise type may introduce a word sense (`07 §2.3`, recognition). */
export function isIntroExerciseType(type: string): boolean {
  return (INTRO_TYPES_RECOGNITION as readonly string[]).includes(type);
}

/**
 * The exercise a first encounter outside a lesson shows (`07 §2.3`, P114).
 *
 * Only recognition types, in `INTRO_TYPES_RECOGNITION` order, then `id`. Unlike
 * `pickReviewExercise` there is no fall-back to any live type: a word with no
 * recognition item is not introduced here, rather than met as a production item.
 */
export function pickIntroExercise<T extends ReviewExerciseCandidate>(
  candidates: readonly T[],
): T | null {
  const recognition = candidates.filter((c) => isIntroExerciseType(c.type));
  return pickReviewExercise(recognition, INTRO_TYPES_RECOGNITION, 0);
}

function compareCandidates(
  a: ReviewExerciseCandidate,
  b: ReviewExerciseCandidate,
  order: readonly string[],
): number {
  const byRank = rankOf(a.type, order) - rankOf(b.type, order);
  if (byRank !== 0) return byRank;
  if (a.type !== b.type) return a.type < b.type ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

/** Types the list does not name sort after every named type, then by their own id. */
function rankOf(type: string, order: readonly string[]): number {
  const index = order.indexOf(type);
  return index === -1 ? order.length : index;
}
