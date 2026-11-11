import { State, createEmptyCard, fsrs, generatorParameters, type Card as LibCard } from 'ts-fsrs';
import { C } from '../constants.js';
import {
  RATINGS,
  type Card,
  type CardState,
  type Rating,
  type ReviewLogEntry,
  type ScheduleResult,
  type SrsConfig,
} from './types.js';

/**
 * The `ts-fsrs` adapter — deliberately the only file in the repo that imports it.
 *
 * `07 §2.1` warned that the library's major had moved and that `generatorParameters`
 * keys and the `w` vector length were the parts most likely to have changed. Checked
 * against the installed `ts-fsrs@6.0.0`:
 *
 * - It implements **FSRS-6**, not the FSRS-5 that `PLAN.md` D6 names. The `w` vector
 *   is **21** parameters, not FSRS-5's 19. `srs_parameters.weights` is `real[]` with
 *   no length constraint, so it stores either — but the optimiser output and the
 *   ±40% clamp in `07 §2.5` are now over 21 weights. Raised as a note in `PLAN.md §9`;
 *   the documented behaviour (FSRS via `ts-fsrs`, wrapped so it is replaceable) is
 *   what is implemented here.
 * - `generatorParameters` accepts `request_retention`, `maximum_interval`, `w`,
 *   `enable_fuzz`, `enable_short_term`, `learning_steps`, `relearning_steps`. The
 *   four keys `07 §2.1`'s sketch passes are all still valid.
 * - `Rating` is `{ Again: 1, Hard: 2, Good: 3, Easy: 4 }`, matching `RATINGS` exactly.
 * - FSRS-6's card carries `learning_steps`, which `06 §7.1` has no column for. See
 *   DBQ4 in `06 §17`; `Card.learningSteps` here round-trips it so the engine is
 *   correct the moment the column exists.
 * - FSRS-6 **dropped `elapsed_days`** from both its card and its review log; it is
 *   derived from `last_review` at review time. `06 §7.1` still has the column, so it
 *   is computed here and remains meaningful as a record of the actual interval.
 *
 * ⚠️ **`fsrs().next()` is marked deprecated in v6** in favour of
 * `DefaultScheduler(params).review({ card, now, grade })`. This adapter stays on
 * `next()` deliberately, and it is a founder call to move (noted in `PLAN.md §9`):
 *
 *   - `next()` is **synchronous**; `DefaultScheduler()` returns a promise, so moving
 *     makes scheduler construction async. The engine is pure synchronous maths and
 *     `11 §8.2`'s property tests replay thousands of logs — async would spread
 *     through selection, XP and GP for no behavioural gain.
 *   - The new API returns a **different card shape** (`dueAt`, `learningStep`,
 *     `stabilityFast`, `cardId`, and **fractional** `scheduledDays`), which does not
 *     match the columns `06 §7.1` declares.
 *   - They **schedule differently out of the box**: on a first `GOOD`, `next()`
 *     keeps the card in `learning` at 10 minutes, while the new scheduler graduates
 *     it to `review` at ~4.8 days. That is learner-visible scheduling, so it is not
 *     an implementation detail to swap silently.
 *
 * Everything else in the engine speaks `Card` from `./types.js`, so replacing the
 * library — or taking the new API — is a change to this one file.
 */

export const DEFAULT_SRS: SrsConfig = {
  requestRetention: C.srs.requestRetention,
  maximumInterval: C.srs.maxInterval,
  enableFuzz: true,
};

const STATE_TO_LIB: Record<Exclude<CardState, 'suspended'>, State> = {
  new: State.New,
  learning: State.Learning,
  review: State.Review,
  relearning: State.Relearning,
};

const LIB_TO_STATE: Record<State, Exclude<CardState, 'suspended'>> = {
  [State.New]: 'new',
  [State.Learning]: 'learning',
  [State.Review]: 'review',
  [State.Relearning]: 'relearning',
};

/** A brand-new card for a target the learner has not seen. */
export function newCard(createdAt: number): Card {
  const lib = createEmptyCard(new Date(createdAt));
  return {
    state: 'new',
    stability: lib.stability,
    difficulty: lib.difficulty,
    due: lib.due.getTime(),
    lastReviewAt: null,
    reps: 0,
    lapses: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    learningSteps: 0,
    maturedAt: null,
  };
}

function toLib(card: Card): LibCard {
  // A suspended card is ours, not FSRS's. It is scheduled as whatever it was before
  // suspension; `review` is the only state a leech can have reached (8 lapses).
  const state = card.state === 'suspended' ? 'review' : card.state;
  const lastReview = card.lastReviewAt;
  return {
    due: new Date(card.due),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduled_days: card.scheduledDays,
    learning_steps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    state: STATE_TO_LIB[state],
    ...(lastReview !== null ? { last_review: new Date(lastReview) } : {}),
  };
}

function elapsedDaysSince(lastReviewAt: number | null, reviewedAt: number): number {
  if (lastReviewAt === null) return 0;
  return Math.max(0, (reviewedAt - lastReviewAt) / 86_400_000);
}

/**
 * Schedules one review. Pure: everything it needs is an argument, and it returns both
 * the new card AND the log entry ring 2 must append — never writes anything itself.
 *
 * CLAUDE.md §5: always append the review, then derive the card. A `srs_cards` row
 * written without its `srs_reviews` row is unreproducible and breaks offline
 * reconciliation.
 */
export function scheduleCard(
  card: Card,
  rating: Rating,
  reviewedAt: number,
  cfg: SrsConfig = DEFAULT_SRS,
): ScheduleResult {
  const scheduler = fsrs(
    generatorParameters({
      request_retention: cfg.requestRetention,
      maximum_interval: cfg.maximumInterval,
      enable_fuzz: cfg.enableFuzz,
      ...(cfg.weights !== undefined ? { w: [...cfg.weights] } : {}),
    }),
  );

  const review: ReviewLogEntry = {
    rating,
    stateBefore: card.state,
    stabilityBefore: card.stability,
    difficultyBefore: card.difficulty,
    dueBefore: card.due,
    scheduledDaysBefore: card.scheduledDays,
    elapsedDays: elapsedDaysSince(card.lastReviewAt, reviewedAt),
    reviewedAt,
  };

  const raw = scheduler.next(toLib(card), new Date(reviewedAt), rating).card;

  /**
   * Enforce `maximumInterval` here, because the library does not on this path.
   *
   * Verified against `ts-fsrs@6.0.0`: with `maximum_interval: 365`, an `EASY` on a
   * card reviewed 388 days late returns `scheduled_days: 375`. The v6 maximum-interval
   * clamp lives in `schedulerMaximumIntervalMiddleware`, which the `fsrs()` entry
   * point does not wire in. `07 §2.1` sets the limit to 365 and `06 §7.1` stores it,
   * so a 375-day interval violates stated policy — and absorbing exactly this kind of
   * library behaviour is what the adapter boundary is for. Noted as AQ6 in `07 §15.1`.
   */
  const next =
    raw.scheduled_days > cfg.maximumInterval
      ? {
          ...raw,
          scheduled_days: cfg.maximumInterval,
          due: new Date(reviewedAt + cfg.maximumInterval * 86_400_000),
        }
      : raw;

  const matured =
    card.maturedAt === null &&
    LIB_TO_STATE[next.state] === 'review' &&
    next.scheduled_days >= C.srs.maturityDays;

  const becameLeech = next.lapses >= C.srs.leechLapses && card.lapses < C.srs.leechLapses;

  const updated: Card = {
    // `07 §2.6`: a leech is suspended, surfaced in the Mistake Ledger with a different
    // teaching approach, and re-introduced only on the learner's action.
    state: becameLeech ? 'suspended' : LIB_TO_STATE[next.state],
    stability: next.stability,
    difficulty: next.difficulty,
    due: next.due.getTime(),
    lastReviewAt: reviewedAt,
    reps: next.reps,
    lapses: next.lapses,
    // FSRS-6 no longer reports this; it is the real interval this review covered.
    elapsedDays: review.elapsedDays,
    scheduledDays: next.scheduled_days,
    learningSteps: next.learning_steps,
    // Once only, ever: the date is what the word journal records (`07 §2.4`).
    maturedAt: matured ? reviewedAt : card.maturedAt,
  };

  return { card: updated, review, maturedNow: matured, becameLeech };
}

/**
 * An entry in a replayable review log.
 *
 * `sequence` is the tiebreaker, and it is not optional padding. `11 §8.2` asks that
 * "replaying a review log in clientTs order always reproduces the same card state" —
 * but **`clientTs` alone is not a total order**: two answers submitted offline in the
 * same millisecond sort differently depending on the order they happen to arrive in,
 * because `Array.sort` is stable. A property test found exactly that, with two
 * reviews at the same instant.
 *
 * In the database the tiebreaker exists already: `srs_reviews.id` is a UUIDv7, so it
 * is time-ordered and unique (`06 §0`). Ring 2 passes it here. Where it is absent,
 * the entry's index in the supplied array is used, which at least makes a single
 * replay self-consistent. Raised as AQ5 in `07 §15.1`.
 */
export interface ReplayEntry {
  readonly rating: Rating;
  readonly reviewedAt: number;
  /** `srs_reviews.id` (UUIDv7) or any stable monotonic key. */
  readonly sequence?: string | number;
}

/** A total order over review entries: timestamp, then the stable tiebreaker. */
export function compareReplayEntries(
  a: ReplayEntry & { fallback: number },
  b: ReplayEntry & { fallback: number },
): number {
  if (a.reviewedAt !== b.reviewedAt) return a.reviewedAt - b.reviewedAt;
  const as = a.sequence ?? a.fallback;
  const bs = b.sequence ?? b.fallback;
  if (as === bs) return 0;
  // Compare as strings when either side is one, so a UUIDv7 orders lexicographically
  // (which for v7 is the same as chronologically).
  if (typeof as === 'string' || typeof bs === 'string') {
    return String(as) < String(bs) ? -1 : 1;
  }
  return as - bs;
}

/**
 * Replays a review log onto a fresh card, in total order.
 *
 * `11 §8.2` makes this a required property test: replaying a log always reproduces
 * the same card state. It is also how offline reconciliation works — the device and
 * the server run this same function over the same log and must agree.
 *
 * Fuzz is disabled during replay. Fuzz is a deliberate jitter on the due date, and
 * jitter is exactly what cannot be reproduced; `07 §2.6` enables it for live
 * scheduling to prevent pile-ups, not for determinism.
 */
export function replayReviews(
  createdAt: number,
  log: readonly ReplayEntry[],
  cfg: SrsConfig = DEFAULT_SRS,
): Card {
  const deterministic: SrsConfig = { ...cfg, enableFuzz: false };
  const ordered = log
    .map((entry, index) => ({ ...entry, fallback: index }))
    .sort(compareReplayEntries);

  let card = newCard(createdAt);
  for (const entry of ordered) {
    card = scheduleCard(card, entry.rating, entry.reviewedAt, deterministic).card;
  }
  return card;
}

export { RATINGS };
