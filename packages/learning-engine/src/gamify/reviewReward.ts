import { C, PEARLS } from '../constants.js';
import { computeDailyGp, EMPTY_DAY, type GpAward } from '../forest/gp.js';
import { MAX_STAGE, treeVisual } from '../forest/tree.js';
import type { LocalDate } from '../timing/localDay.js';
import { allocateGp, firstMilestonePearls, type DayBefore, type GpRow } from './completion.js';
import { qualifies, resolveStreak, type StreakState } from './streak.js';

/**
 * What one graded SRS review earns — `POST /v1/review/cards/{id}/grade`, `07 §9`, `§13`.
 *
 * The review twin of `completeLesson`, and pure for the same reason (CLAUDE.md §3.2):
 *
 * - **XP** — `07 §15` GQ13: `C.xp.perCorrect` for a correct answer, 0 for a wrong one.
 *   No completion, perfect, combo or first-of-the-day bonus: those belong to sessions.
 * - **GP** — `07 §13.1`: 1 per review, counted only while the day's review sub-cap
 *   (30) has room; 12 for a word that joined a journal for the first time; the goal and
 *   streak terms on their transition only. Capped against the day.
 * - **Streak** — `07 §9.3`: this review qualifies the day if it makes the 5th review,
 *   meets the goal, or a lesson was already completed today.
 * - **Pearls** — the goal, a first-ever streak milestone (GQ17), tree stages.
 */
export interface ReviewRewardInput {
  readonly correct: boolean;
  /** A word that joined a tree's journal for the first time on this review. */
  readonly wordNewlyMatured: boolean;
  readonly today: LocalDate;
  readonly nowMs: number;
  readonly day: DayBefore;
  readonly streak: StreakState;
  readonly onVacation: boolean;
  readonly treeGpBefore: number;
}

export interface ReviewReward {
  readonly xp: number;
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
    readonly stagesReached: readonly number[];
    readonly completedNow: boolean;
  };
  readonly pearls: readonly {
    readonly reason: 'daily_goal' | 'streak_milestone' | 'tree_stage' | 'tree_completed';
    readonly amount: number;
  }[];
}

export function reviewReward(input: ReviewRewardInput): ReviewReward {
  const xp = input.correct ? C.xp.perCorrect : 0;

  const earnedXp = input.day.xp + xp;
  const metBefore = input.day.xp >= input.day.goalXp;
  const met = earnedXp >= input.day.goalXp;
  const metNow = met && !metBefore;

  const qualified = qualifies({
    dailyGoalMet: met,
    lessonsCompleted: input.day.lessons,
    reviewsCompleted: input.day.reviews + 1,
  });
  const streak = resolveStreak(input.streak, input.today, qualified, input.nowMs, {
    onVacation: input.onVacation,
  });
  const streakExtendedNow = streak.lastActiveDate !== input.streak.lastActiveDate;

  // The review term counts only while the day's sub-cap has room; past it, the
  // review still schedules the card, it just stops growing the tree.
  const reviewCounts = input.day.reviews < C.gp.subCaps.review ? 1 : 0;
  const gp = computeDailyGp(
    {
      ...EMPTY_DAY,
      reviews: reviewCounts,
      wordsMatured: input.wordNewlyMatured ? 1 : 0,
      dailyGoalMet: metNow,
      streakActive: streakExtendedNow,
    },
    input.day.gpAwarded,
  );

  const before = treeVisual(input.treeGpBefore);
  const gpAfter = input.treeGpBefore + gp.awarded;
  const after = treeVisual(gpAfter);
  const stagesReached: number[] = [];
  for (let s = before.stage + 1; s <= after.stage; s++) stagesReached.push(s);
  const completedNow = before.stage < MAX_STAGE && after.stage === MAX_STAGE;

  const pearls = [
    { reason: 'daily_goal' as const, amount: metNow ? PEARLS.dailyGoalMet : 0 },
    {
      reason: 'streak_milestone' as const,
      amount: firstMilestonePearls(input.streak.longestLength, streak.longestLength),
    },
    { reason: 'tree_stage' as const, amount: stagesReached.length * PEARLS.treeStageUp },
    { reason: 'tree_completed' as const, amount: completedNow ? PEARLS.treeCompleted : 0 },
  ].filter((p) => p.amount > 0);

  return {
    xp,
    goal: { targetXp: input.day.goalXp, earnedXp, met, metNow },
    streak,
    streakExtendedNow,
    gp,
    gpRows: allocateGp(gp),
    tree: {
      gpBefore: input.treeGpBefore,
      gpAfter,
      stageBefore: before.stage,
      stageAfter: after.stage,
      stagesReached,
      completedNow,
    },
    pearls,
  };
}
