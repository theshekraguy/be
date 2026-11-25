import { C } from '../constants.js';

/** XP — `07 §9.1`. */

export interface SessionSummary {
  readonly itemsCorrect: number;
  readonly completed: boolean;
  readonly mistakes: number;
  readonly comboMultiplierAvg: number;
  readonly mode:
    | 'normal'
    | 'practice'
    | 'legendary'
    | 'timed'
    | 'review'
    | 'repair'
    | 'checkpoint'
    | 'placement';
  readonly isFirstSessionToday: boolean;
}

export interface XpBreakdown {
  readonly base: number;
  readonly completion: number;
  readonly perfect: number;
  readonly combo: number;
  readonly speed: number;
  readonly legendary: number;
  readonly firstToday: number;
  readonly total: number;
}

/**
 * Broken down rather than returned as one number, for two reasons: the learner sees
 * why they earned what they earned, and a disputed total is debuggable from the
 * `xp_events` ledger (CLAUDE.md §5).
 */
export function sessionXp(s: SessionSummary): XpBreakdown {
  const base = s.itemsCorrect * C.xp.perCorrect;
  const completion = s.completed ? C.xp.completion : 0;
  const perfect = s.completed && s.mistakes === 0 ? C.xp.perfect : 0;
  const combo = Math.round(base * (s.comboMultiplierAvg - 1));
  const speed = s.mode === 'timed' ? Math.min(15, s.itemsCorrect) : 0;
  const legendary = s.mode === 'legendary' ? Math.round(base * 0.5) : 0;
  const firstToday = s.isFirstSessionToday ? C.xp.firstToday : 0;

  return {
    base,
    completion,
    perfect,
    combo,
    speed,
    legendary,
    firstToday,
    total: base + completion + perfect + combo + speed + legendary + firstToday,
  };
}

/**
 * The in-session combo — `07 §9.1`. Five correct in a row ramps 1.0 → 1.5; one wrong
 * answer resets it to 1.0.
 */
export function comboMultiplier(streakInSession: number): number {
  if (streakInSession < C.xp.comboStart) return 1.0;
  return Math.min(C.xp.comboMax, 1.0 + (streakInSession - (C.xp.comboStart - 1)) * 0.05);
}

/** The daily XP target for each goal setting (`07 §9.1`). */
export function dailyGoalXp(goal: 'casual' | 'regular' | 'serious' | 'intense'): number {
  return C.goals[goal];
}

/** The minutes a goal is named for (`03 ON-3`) — what the picker shows beside the XP. */
export function dailyGoalMinutes(goal: 'casual' | 'regular' | 'serious' | 'intense'): number {
  return C.goalMinutes[goal];
}

/**
 * The goal setting a stored XP target came from, or null when it matches none of the
 * four (AQ26). The inverse of `dailyGoalXp`; every target the API writes is one of them.
 */
export function dailyGoalFromXp(xp: number): 'casual' | 'regular' | 'serious' | 'intense' | null {
  for (const goal of ['casual', 'regular', 'serious', 'intense'] as const) {
    if (C.goals[goal] === xp) return goal;
  }
  return null;
}

/**
 * League XP excludes rewarded-ad XP and exam XP — `07 §9.5`.
 *
 * Otherwise money buys rank (watch an ad, climb) and exam timing games the league.
 * Only learning XP counts. Leagues are v0.2 (`20 §4`) but the exclusion lives here
 * so ad XP is never mixed into the league total in the first place.
 */
export const LEAGUE_EXCLUDED_XP_KINDS = ['rewarded_ad', 'exam'] as const;

export function countsTowardLeague(kind: string): boolean {
  return !(LEAGUE_EXCLUDED_XP_KINDS as readonly string[]).includes(kind);
}
