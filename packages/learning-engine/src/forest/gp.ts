import { C, GP_WEIGHTS } from '../constants.js';

/**
 * GP accrual — `07 §13.1`. The Forest's entire economy.
 *
 * Invariants, all property-tested per `11 §8.2`:
 *   - GP is never negative
 *   - the daily total never exceeds 110
 *   - `sum(gp_events) === trees.gp` for that tree
 *   - a `word_matured` event fires at most once per word per user, ever
 *
 * And the one that governs the whole file — **I4: never punish absence with loss.**
 * There is no code path here that reduces GP. If you are writing `gp = gp - x`, stop
 * (CLAUDE.md §1). Absence reduces `vigour`, which is visual, and nothing else.
 */

export interface DayEvents {
  readonly lessons: number;
  readonly perfectLessons: number;
  readonly reviews: number;
  readonly wordsMatured: number;
  readonly speakingScored70Plus: number;
  readonly writingScored: number;
  readonly dailyGoalMet: boolean;
  readonly allQuestsDone: boolean;
  readonly streakActive: boolean;
  readonly milestoneExamsPassed: number;
  readonly checkpointsPassed: number;
}

export const EMPTY_DAY: DayEvents = {
  lessons: 0,
  perfectLessons: 0,
  reviews: 0,
  wordsMatured: 0,
  speakingScored70Plus: 0,
  writingScored: 0,
  dailyGoalMet: false,
  allQuestsDone: false,
  streakActive: false,
  milestoneExamsPassed: 0,
  checkpointsPassed: 0,
};

export interface GpAward {
  /** What is actually credited, after the daily cap. */
  readonly awarded: number;
  /** Before the cap, so the UI can honestly say "today's cap reached". */
  readonly raw: number;
  readonly capped: boolean;
  /** Per-term, for the `gp_events` ledger rows ring 2 appends. */
  readonly breakdown: Readonly<Record<keyof typeof GP_WEIGHTS, number>>;
}

/**
 * The sub-caps exist so one cheap action cannot dominate. Review is 1 GP but
 * uncapped it would let 110 taps substitute for real study; speaking and writing are
 * capped because they are the expensive ones.
 */
export function computeDailyGp(e: DayEvents, alreadyAwardedToday: number): GpAward {
  const countedReviews = Math.min(nonNegative(e.reviews), C.gp.subCaps.review);
  const countedSpeaking = Math.min(nonNegative(e.speakingScored70Plus), C.gp.subCaps.speaking);
  const countedWriting = Math.min(nonNegative(e.writingScored), C.gp.subCaps.writing);

  const breakdown = {
    lesson: nonNegative(e.lessons) * GP_WEIGHTS.lesson,
    perfect_lesson: nonNegative(e.perfectLessons) * GP_WEIGHTS.perfect_lesson,
    review: countedReviews * GP_WEIGHTS.review,
    // The heaviest term in the formula, deliberately: a matured word is the only
    // honest evidence of learning the product has (`20 §9`).
    word_matured: nonNegative(e.wordsMatured) * GP_WEIGHTS.word_matured,
    speaking: countedSpeaking * GP_WEIGHTS.speaking,
    writing: countedWriting * GP_WEIGHTS.writing,
    daily_goal: e.dailyGoalMet ? GP_WEIGHTS.daily_goal : 0,
    all_quests: e.allQuestsDone ? GP_WEIGHTS.all_quests : 0,
    streak: e.streakActive ? GP_WEIGHTS.streak : 0,
    milestone_exam: nonNegative(e.milestoneExamsPassed) * GP_WEIGHTS.milestone_exam,
    checkpoint: nonNegative(e.checkpointsPassed) * GP_WEIGHTS.checkpoint,
  } as const;

  const raw = Object.values(breakdown).reduce((sum, v) => sum + v, 0);
  const headroom = Math.max(0, C.gp.dailyCap - Math.max(0, alreadyAwardedToday));

  return { awarded: Math.min(raw, headroom), raw, capped: raw > headroom, breakdown };
}

/** A negative count is a caller bug; treating it as zero keeps I4 true regardless. */
function nonNegative(n: number): number {
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** How much GP is still available today. */
export function gpHeadroom(alreadyAwardedToday: number): number {
  return Math.max(0, C.gp.dailyCap - Math.max(0, alreadyAwardedToday));
}

/**
 * Sums a ledger. `11 §8.2` requires `sum(gp_events) === trees.gp`, so the rollup is
 * computed HERE from the events rather than maintained alongside them — a counter
 * that can disagree with its ledger eventually does.
 *
 * `correction` rows are how a wrong value is fixed, since the ledger is append-only
 * (CLAUDE.md §5). They may be negative, which is the one place a negative amount is
 * legitimate — but the total is still floored at zero, because I4 holds even when
 * somebody books a bad correction.
 */
export function sumGpEvents(events: readonly { amount: number }[]): number {
  return Math.max(
    0,
    events.reduce((sum, e) => sum + e.amount, 0),
  );
}
