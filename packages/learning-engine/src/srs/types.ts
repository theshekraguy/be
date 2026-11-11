/** SRS types. These are the engine's own shapes, not the library's — the point of
 *  the adapter boundary is that `ts-fsrs` can be replaced without touching these. */

export const RATINGS = { AGAIN: 1, HARD: 2, GOOD: 3, EASY: 4 } as const;
export type Rating = (typeof RATINGS)[keyof typeof RATINGS];

/** Matches the `srs_state` enum in `06 §7.1`, which adds `suspended` to FSRS's four. */
export type CardState = 'new' | 'learning' | 'review' | 'relearning' | 'suspended';

/** `07 §2.3`: up to four cards per word sense, introduced progressively. */
export type CardDirection = 'recognition' | 'listening' | 'production' | 'speaking';

export interface Card {
  readonly state: CardState;
  /** S — days until recall probability falls to the target. */
  readonly stability: number;
  /** D — 1..10. */
  readonly difficulty: number;
  /** Epoch ms. */
  readonly due: number;
  readonly lastReviewAt: number | null;
  readonly reps: number;
  readonly lapses: number;
  readonly elapsedDays: number;
  readonly scheduledDays: number;
  /**
   * FSRS-6's position in the learning-steps sequence.
   *
   * ts-fsrs 6 added this to its card and it must be persisted: dropping it keeps a
   * card in `learning` on a 20-minute interval instead of graduating it to `review`
   * at 2 days, so the card never matures and never reaches the word journal.
   * `06 §7.1` has no column for it yet — see DBQ4 in `06 §17`.
   */
  readonly learningSteps: number;
  /** Set once, ever, the first time the card is scheduled >= 21 days out. */
  readonly maturedAt: number | null;
}

/** What a review produced, plus the events ring 2 must persist. */
export interface ScheduleResult {
  readonly card: Card;
  /** `11 §8.2`: replaying these in `clientTs` order must reproduce the card exactly. */
  readonly review: ReviewLogEntry;
  /** True only on the review that matured the card. Drives a `word_matured` GP event. */
  readonly maturedNow: boolean;
  /** `07 §2.6`: 8 lapses auto-suspends and sends the card to the Mistake Ledger. */
  readonly becameLeech: boolean;
}

export interface ReviewLogEntry {
  readonly rating: Rating;
  /** The state BEFORE this review — what makes the log replayable. */
  readonly stateBefore: CardState;
  readonly stabilityBefore: number;
  readonly difficultyBefore: number;
  readonly dueBefore: number;
  readonly scheduledDaysBefore: number;
  readonly elapsedDays: number;
  readonly reviewedAt: number;
}

export interface SrsConfig {
  readonly requestRetention: number;
  readonly maximumInterval: number;
  /** A personalised `w` vector from `07 §2.5`, or undefined for the library defaults. */
  readonly weights?: readonly number[] | undefined;
  /** Spreads due dates so reviews do not pile up on one day. */
  readonly enableFuzz: boolean;
}

/** An exercise's own response-time statistics. Never global constants (`07 §2.2`). */
export interface ExerciseStats {
  readonly type: string;
  readonly medianElapsedMs: number | null;
}

/** What actually happened, from which the FSRS rating is derived. */
export interface Outcome {
  readonly correct: boolean;
  readonly attemptNo: number;
  readonly usedHint: boolean;
  readonly usedExplain: boolean;
  readonly elapsedMs: number;
  /** `07 §2.2`: EASY is only ever awarded on a production type. */
  readonly productionType: boolean;
  /** A fuzzy/typo match is correct but maps to HARD, never EASY (`07 §3.3`). */
  readonly typoMatch?: boolean;
}
