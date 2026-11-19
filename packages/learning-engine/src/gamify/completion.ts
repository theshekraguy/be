import { GP_WEIGHTS, PEARLS } from '../constants.js';
import { computeDailyGp, EMPTY_DAY, type GpAward } from '../forest/gp.js';
import { MAX_STAGE, treeVisual } from '../forest/tree.js';
import type { LocalDate } from '../timing/localDay.js';
import { resolveStreak, type StreakState } from './streak.js';
import { comboMultiplier, sessionXp, type SessionSummary, type XpBreakdown } from './xp.js';

/**
 * Everything one completed lesson earns — `05 §4.4` `complete`, `07 §9`, `07 §13`.
 *
 * Ring 1, pure. Ring 2 loads the learner's state for the day, calls this once, and
 * appends exactly the rows it returns. Nothing here reads a clock or a database, so
 * the server and the device decide the same thing from the same inputs (CLAUDE.md
 * §3.2) — which is what keeps a learner's XP from moving after a sync.
 *
 * I4 holds by construction: every amount returned is ≥ 0, and nothing is subtracted.
 */

/** One server-recorded answer, in the order it was given. */
export interface RecordedAnswer {
  readonly correct: boolean;
}

export interface AnswerTally {
  readonly itemsCorrect: number;
  readonly mistakes: number;
  /**
   * The mean combo multiplier over CORRECT answers. Each correct answer earns
   * `C.xp.perCorrect × its multiplier`, so `base × mean` is exactly what they earned
   * together and `07 §9.1`'s `base × (avg − 1)` is the combo bonus.
   */
  readonly comboMultiplierAvg: number;
  readonly maxCombo: number;
  /**
   * The multiplier of the run still open at the end of the list. One wrong answer
   * resets it to 1.0. This is what an in-progress answer shows; `comboMultiplierAvg`
   * is what a completed lesson pays.
   */
  readonly currentComboMultiplier: number;
}

/** `07 §9.1`'s combo, walked over the answers: one wrong resets it to 1.0. */
export function tallyAnswers(answers: readonly RecordedAnswer[]): AnswerTally {
  let run = 0;
  let maxCombo = 0;
  let itemsCorrect = 0;
  let mistakes = 0;
  let multiplierSum = 0;
  for (const a of answers) {
    if (a.correct) {
      run += 1;
      itemsCorrect += 1;
      multiplierSum += comboMultiplier(run);
      maxCombo = Math.max(maxCombo, run);
    } else {
      run = 0;
      mistakes += 1;
    }
  }
  return {
    itemsCorrect,
    mistakes,
    comboMultiplierAvg: itemsCorrect === 0 ? 1 : multiplierSum / itemsCorrect,
    maxCombo,
    currentComboMultiplier: comboMultiplier(run),
  };
}

/** The learner's day so far, before this lesson. All from the ledgers and rollups. */
export interface DayBefore {
  readonly xp: number;
  readonly lessons: number;
  readonly reviews: number;
  readonly gpAwarded: number;
  readonly goalXp: number;
}

export interface LessonCompletionInput {
  readonly answers: readonly RecordedAnswer[];
  readonly mode: SessionSummary['mode'];
  /**
   * Words that joined a tree's journal for the FIRST time in this session. Not
   * "cards that matured": `07 §13.1` fires `word_matured` at most once per word per
   * learner, ever, and a second direction maturing is not a second word.
   */
  readonly wordsNewlyMatured: number;
  readonly today: LocalDate;
  readonly nowMs: number;
  readonly day: DayBefore;
  readonly streak: StreakState;
  readonly onVacation: boolean;
  readonly treeGpBefore: number;
  readonly dueReviews: number;
  /**
   * GQ25: true when this lesson is a checkpoint the learner just passed for the first
   * time (`checkpointGpDue`). It adds the checkpoint's GP, still under the daily cap.
   */
  readonly checkpointPassedFirstTime?: boolean;
}

export type XpSource = 'lesson' | 'perfect' | 'combo';
export type GpSource = keyof typeof GP_WEIGHTS;
export type PearlReason =
  'lesson' | 'daily_goal' | 'streak_milestone' | 'tree_stage' | 'tree_completed';

export interface GpRow {
  readonly source: GpSource;
  readonly amount: number;
  /** Set only when the daily cap cut this row; the uncapped figure, for transparency. */
  readonly cappedFrom: number | null;
}

export interface LessonCompletion {
  readonly tally: AnswerTally;
  readonly perfect: boolean;
  readonly xp: XpBreakdown;
  /** Non-zero rows only. They sum to `xp.total`. */
  readonly xpRows: readonly { readonly source: XpSource; readonly amount: number }[];
  readonly goal: {
    readonly targetXp: number;
    readonly earnedXp: number;
    readonly met: boolean;
    readonly metNow: boolean;
  };
  readonly streak: StreakState;
  readonly streakExtendedNow: boolean;
  readonly gp: GpAward;
  /** Non-zero rows only. They sum to `gp.awarded`. */
  readonly gpRows: readonly GpRow[];
  readonly tree: {
    readonly gpBefore: number;
    readonly gpAfter: number;
    readonly stageBefore: number;
    readonly stageAfter: number;
    readonly within: number;
    /** Each stage reached in this lesson, ascending. */
    readonly stagesReached: readonly number[];
    readonly completedNow: boolean;
  };
  /** Non-zero rows only. */
  readonly pearls: readonly { readonly reason: PearlReason; readonly amount: number }[];
  /** Founder, 2026-11-18 (`07 §15` GQ15): reviews first, then the goal, then rest. */
  readonly nextSuggestion: 'review' | 'lesson' | 'rest';
}

export function completeLesson(input: LessonCompletionInput): LessonCompletion {
  const tally = tallyAnswers(input.answers);
  const perfect = tally.mistakes === 0;

  const xp = sessionXp({
    itemsCorrect: tally.itemsCorrect,
    completed: true,
    mistakes: tally.mistakes,
    comboMultiplierAvg: tally.comboMultiplierAvg,
    mode: input.mode,
    isFirstSessionToday: input.day.lessons === 0 && input.day.reviews === 0,
  });

  // Everything `sessionXp` adds that is not perfect or combo is the lesson's own
  // XP — base, completion, first-of-the-day, and the mode bonuses.
  const xpRows = nonZero([
    { source: 'lesson' as const, amount: xp.total - xp.perfect - xp.combo },
    { source: 'perfect' as const, amount: xp.perfect },
    { source: 'combo' as const, amount: xp.combo },
  ]);

  const earnedXp = input.day.xp + xp.total;
  const metBefore = input.day.xp >= input.day.goalXp;
  const met = earnedXp >= input.day.goalXp;
  const metNow = met && !metBefore;

  // `07 §9.3`: completing a lesson is a qualifying action on its own.
  const streak = resolveStreak(input.streak, input.today, true, input.nowMs, {
    onVacation: input.onVacation,
  });
  const streakExtendedNow = streak.lastActiveDate !== input.streak.lastActiveDate;

  // GP for THIS lesson only. The once-a-day terms are counted on the transition,
  // never again; the cap sees everything already awarded today.
  const gp = computeDailyGp(
    {
      ...EMPTY_DAY,
      lessons: 1,
      perfectLessons: perfect ? 1 : 0,
      wordsMatured: input.wordsNewlyMatured,
      dailyGoalMet: metNow,
      streakActive: streakExtendedNow,
      checkpointsPassed: input.checkpointPassedFirstTime === true ? 1 : 0,
    },
    input.day.gpAwarded,
  );
  const gpRows = allocateGp(gp);

  const before = treeVisual(input.treeGpBefore);
  const gpAfter = input.treeGpBefore + gp.awarded;
  const after = treeVisual(gpAfter);
  const stagesReached: number[] = [];
  for (let s = before.stage + 1; s <= after.stage; s++) stagesReached.push(s);
  const completedNow = before.stage < MAX_STAGE && after.stage === MAX_STAGE;

  const pearls = nonZero([
    {
      reason: 'lesson' as const,
      amount: PEARLS.lessonComplete + (perfect ? PEARLS.perfectLessonBonus : 0),
    },
    { reason: 'daily_goal' as const, amount: metNow ? PEARLS.dailyGoalMet : 0 },
    {
      reason: 'streak_milestone' as const,
      amount: firstMilestonePearls(input.streak.longestLength, streak.longestLength),
    },
    { reason: 'tree_stage' as const, amount: stagesReached.length * PEARLS.treeStageUp },
    { reason: 'tree_completed' as const, amount: completedNow ? PEARLS.treeCompleted : 0 },
  ]);

  return {
    tally,
    perfect,
    xp,
    xpRows,
    goal: { targetXp: input.day.goalXp, earnedXp, met, metNow },
    streak,
    streakExtendedNow,
    gp,
    gpRows,
    tree: {
      gpBefore: input.treeGpBefore,
      gpAfter,
      stageBefore: before.stage,
      stageAfter: after.stage,
      within: after.within,
      stagesReached,
      completedNow,
    },
    pearls,
    nextSuggestion: input.dueReviews > 0 ? 'review' : met ? 'rest' : 'lesson',
  };
}

/**
 * Splits a capped GP award into one ledger row per source.
 *
 * The cap is spent in `GP_WEIGHTS` order, so the split is a pure function of the
 * award and two runtimes write identical rows. `sum(rows) === award.awarded` always:
 * that is what keeps `sum(gp_events) === trees.gp` (`11 §8.2`).
 */
export function allocateGp(award: GpAward): readonly GpRow[] {
  let left = award.awarded;
  const rows: GpRow[] = [];
  for (const source of Object.keys(GP_WEIGHTS) as GpSource[]) {
    const want = award.breakdown[source];
    if (want <= 0) continue;
    const amount = Math.min(want, left);
    left -= amount;
    if (amount > 0) rows.push({ source, amount, cappedFrom: amount < want ? want : null });
  }
  return rows;
}

/**
 * `07 §9.2` streak-milestone pearls, paid the FIRST time a learner's streak ever
 * reaches 7, 30, 100 or 365 days — i.e. when `longestLength` crosses it.
 * `07 §15` GQ17: a break-and-regrow does not pay again, or a weekly break would
 * farm 25 pearls a week.
 */
export function firstMilestonePearls(longestBefore: number, longestAfter: number): number {
  let total = 0;
  for (const [days, pearls] of Object.entries(PEARLS.streakMilestone)) {
    const d = Number(days);
    if (longestBefore < d && longestAfter >= d) total += pearls;
  }
  return total;
}

function nonZero<T extends { readonly amount: number }>(rows: readonly T[]): T[] {
  return rows.filter((r) => r.amount > 0);
}
