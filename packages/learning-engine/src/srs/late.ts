import { DEFAULT_SRS, replayReviews, scheduleCard } from './fsrs.js';
import type { Card, Rating, ScheduleResult, SrsConfig } from './types.js';

/** One row of a card's recorded log, as ring 2 reads it from `srs_reviews`. */
export interface LoggedReview {
  readonly rating: Rating;
  readonly reviewedAt: number;
  /** `srs_reviews.id` (UUIDv7): the tie-break `replayReviews` uses. */
  readonly sequence: string;
  /** The due date the server actually set — fuzz included — so dueness is judged
   *  against what the learner's device was shown, not a recomputation. */
  readonly dueAfter: number;
}

export type LateReview =
  | { readonly kind: 'not_due' }
  | {
      readonly kind: 'slotted';
      /** The late review itself, scheduled from the card as it stood at that moment. */
      readonly review: ScheduleResult;
      /** The card replayed from the whole log, the late review in its place. */
      readonly card: Card;
      /** True when this replay matured a card that had not matured before. */
      readonly maturedNow: boolean;
    };

/**
 * A review that arrives after reviews done later than it — an offline grade synced
 * after the same card was graded online (`05 §8.3`, AQ31 (7)).
 *
 * `05 §8.3`: "Apply in `clientTs` order … The card row is a materialised view of its
 * review log." So the late review is not applied on top of the current card. It is
 * judged against the card AS IT STOOD at `reviewedAt` — due then, by the due date
 * the server had set — and the card is then replayed from the whole log with the
 * late review in its place, exactly as `replayReviews` over the stored log will
 * reproduce it later.
 *
 * Ordering: the late review sorts after any logged review at the same instant. Its
 * row is inserted after theirs, and its UUIDv7 is therefore larger, so a later
 * `replayReviews` over the database agrees.
 *
 * I4: `maturedAt` is never cleared. A late `AGAIN` may mean the replayed card never
 * reaches maturity, but the date the journal recorded stays.
 */
export function slotLateReview(
  createdAt: number,
  log: readonly LoggedReview[],
  rating: Rating,
  reviewedAt: number,
  maturedAt: number | null,
  cfg: SrsConfig = DEFAULT_SRS,
): LateReview {
  const deterministic: SrsConfig = { ...cfg, enableFuzz: false };
  const before = log.filter((r) => r.reviewedAt <= reviewedAt);

  // A card never reviewed before this moment was `new`, and a review cannot grade a
  // new card. Otherwise it was due when the last review before it said it would be.
  const lastBefore = before.reduce<LoggedReview | null>(
    (last, r) => (last === null || later(r, last) ? r : last),
    null,
  );
  if (lastBefore === null || lastBefore.dueAfter > reviewedAt) return { kind: 'not_due' };

  // A leech suspended by then was not on offer either (`07 §2.6`).
  const stateAt = replayReviews(createdAt, before, deterministic);
  if (stateAt.state === 'suspended') return { kind: 'not_due' };
  const review = scheduleCard(stateAt, rating, reviewedAt, deterministic);

  // The late entry needs a sequence that sorts after every same-instant row. The
  // existing rows' ids are UUIDv7 strings; `~` sorts after every hex digit.
  const replayed = replayReviews(
    createdAt,
    [...log, { rating, reviewedAt, sequence: '~' }],
    deterministic,
  );
  const card: Card = { ...replayed, maturedAt: maturedAt ?? replayed.maturedAt };
  return {
    kind: 'slotted',
    review,
    card,
    maturedNow: maturedAt === null && replayed.maturedAt !== null,
  };
}

function later(a: LoggedReview, b: LoggedReview): boolean {
  return a.reviewedAt !== b.reviewedAt ? a.reviewedAt > b.reviewedAt : a.sequence > b.sequence;
}
