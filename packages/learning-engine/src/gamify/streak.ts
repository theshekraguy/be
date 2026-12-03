import { C } from '../constants.js';
import { addDays, daysBetween, type LocalDate } from '../timing/localDay.js';

/**
 * Streaks — `07 §9.3`.
 *
 * I4 governs this file: absence is never punished with loss. A break opens a 48-hour
 * repair window; it does not erase what was earned, and `previousLengthForRepair`
 * holds the old length so repairing restores it rather than starting from one.
 */

export interface StreakState {
  readonly currentLength: number;
  readonly longestLength: number;
  readonly lastActiveDate: LocalDate | null;
  readonly freezesHeld: number;
  readonly frozeYesterday: boolean;
  readonly brokenAt: LocalDate | null;
  readonly repairAvailableUntilMs: number | null;
  readonly previousLengthForRepair: number | null;
  readonly lastFreeRepairDate: LocalDate | null;
}

export const EMPTY_STREAK: StreakState = {
  currentLength: 0,
  longestLength: 0,
  lastActiveDate: null,
  freezesHeld: 0,
  frozeYesterday: false,
  brokenAt: null,
  repairAvailableUntilMs: null,
  previousLengthForRepair: null,
  lastFreeRepairDate: null,
};

/**
 * What counts as a qualifying day — `07 §9.3`.
 *
 * Three paths, so a busy learner on a bad day can still keep the streak honestly.
 * The floor (5 real reviews) is high enough that it is still learning, not a tap.
 */
export interface DayActivity {
  readonly dailyGoalMet: boolean;
  readonly lessonsCompleted: number;
  readonly reviewsCompleted: number;
}

export const MIN_REVIEWS_TO_QUALIFY = 5;

export function qualifies(a: DayActivity): boolean {
  return a.dailyGoalMet || a.lessonsCompleted >= 1 || a.reviewsCompleted >= MIN_REVIEWS_TO_QUALIFY;
}

export interface ResolveOptions {
  /** Super only, max 14 days/year. Days inside it neither extend nor break (`07 §9.3`). */
  readonly onVacation?: boolean;
}

/**
 * Resolves the streak for one qualifying day.
 *
 * `todayLocal` MUST be computed from the tz offset recorded on the event, never from
 * the device's current zone (CLAUDE.md §5) — which is what makes "a timezone change
 * can neither mint nor destroy a streak day" (`11 §8.2`) hold.
 */
export function resolveStreak(
  prev: StreakState,
  todayLocal: LocalDate,
  qualified: boolean,
  nowMs: number,
  opts: ResolveOptions = {},
): StreakState {
  if (!qualified) return prev;
  // A vacation day is neutral: it neither extends nor breaks.
  if (opts.onVacation === true) return prev;
  // Already counted today. Idempotent, which is what makes offline replay safe.
  if (prev.lastActiveDate === todayLocal) return prev;

  if (prev.lastActiveDate === null) return extend(prev, todayLocal);

  const gap = daysBetween(prev.lastActiveDate, todayLocal);

  // A clock moved backwards, or an event arriving out of order. Never penalise it.
  if (gap <= 0) return prev;

  if (gap === 1) return extend(prev, todayLocal);

  // One freeze covers exactly one missed day. It is spent before today's extension can
  // earn one back, so a learner at the cap who lands on a 10th day still gains it.
  if (gap === 2 && prev.freezesHeld > 0) {
    return {
      ...extend({ ...prev, freezesHeld: prev.freezesHeld - 1 }, todayLocal),
      frozeYesterday: true,
    };
  }

  // Broken. I4: nothing earned is deleted — `longestLength` is kept, and the old
  // length is held for the repair window.
  return {
    ...prev,
    currentLength: 1,
    lastActiveDate: todayLocal,
    frozeYesterday: false,
    brokenAt: todayLocal,
    repairAvailableUntilMs: nowMs + C.streak.repairWindowHours * 3_600_000,
    previousLengthForRepair: prev.currentLength,
  };
}

function extend(prev: StreakState, todayLocal: LocalDate): StreakState {
  const currentLength = prev.currentLength + 1;
  return {
    ...prev,
    currentLength,
    freezesHeld: withEarnedFreeze(prev.freezesHeld, currentLength),
    longestLength: Math.max(prev.longestLength, currentLength),
    lastActiveDate: todayLocal,
    frozeYesterday: false,
    brokenAt: null,
    repairAvailableUntilMs: null,
    previousLengthForRepair: null,
  };
}

/**
 * `03 GM-3`: a freeze is earned on reaching every `freezeEarnEveryDays`-th day of a
 * streak, up to `freezeMaxHeld` (`07 §15` GQ26). Only a length the learner newly
 * reaches calls this, so replaying a day earns nothing twice; a streak that breaks and
 * regrows earns again, which is still one per 10 days of streak.
 */
export function withEarnedFreeze(freezesHeld: number, lengthReached: number): number {
  const earns = lengthReached > 0 && lengthReached % C.streak.freezeEarnEveryDays === 0;
  return earns && freezesHeld < C.streak.freezeMaxHeld ? freezesHeld + 1 : freezesHeld;
}

export interface RepairEligibility {
  readonly eligible: boolean;
  /** Free once per rolling 30 days; after that 100 pearls. NEVER money (`07 §9.3`). */
  readonly costPearls: number;
  readonly reason?: 'no_break' | 'window_closed';
}

export function repairEligibility(
  state: StreakState,
  todayLocal: LocalDate,
  nowMs: number,
): RepairEligibility {
  if (state.previousLengthForRepair === null || state.repairAvailableUntilMs === null) {
    return { eligible: false, costPearls: 0, reason: 'no_break' };
  }
  if (nowMs > state.repairAvailableUntilMs) {
    return { eligible: false, costPearls: 0, reason: 'window_closed' };
  }
  const free =
    state.lastFreeRepairDate === null ||
    daysBetween(state.lastFreeRepairDate, todayLocal) >= C.streak.freeRepairEveryDays;
  return { eligible: true, costPearls: free ? 0 : C.streak.repairCostPearls };
}

/** `03 GM-4`: a 15-item repair session restores `previousLengthForRepair + 1`. */
export function applyRepair(
  state: StreakState,
  todayLocal: LocalDate,
  wasFree: boolean,
): StreakState {
  const restored = (state.previousLengthForRepair ?? 0) + 1;
  return {
    ...state,
    currentLength: restored,
    freezesHeld: withEarnedFreeze(state.freezesHeld, restored),
    longestLength: Math.max(state.longestLength, restored),
    lastActiveDate: todayLocal,
    brokenAt: null,
    repairAvailableUntilMs: null,
    previousLengthForRepair: null,
    lastFreeRepairDate: wasFree ? todayLocal : state.lastFreeRepairDate,
  };
}

/** `07 §14` streak.atRiskHourLocal = 20.5 — the "streak at risk" push at 20:30 local. */
export function atRisk(state: StreakState, todayLocal: LocalDate, localHour: number): boolean {
  if (state.currentLength === 0) return false;
  if (state.lastActiveDate === todayLocal) return false;
  return localHour >= C.streak.atRiskHourLocal;
}

export { addDays };

/**
 * The streak length to SHOW on `today` — `24 §5` P55. The stored length only moves on
 * the next qualifying action (`resolveStreak`), so a learner away for a week would
 * otherwise still see their old number. Active today or yesterday → the stored
 * length; one missed day with a freeze held → still the stored length, because the
 * freeze will cover it (`07 §9.3`); anything longer → 0. Nothing is written: the
 * break is recorded when the learner next acts, and I4 keeps `longestLength`.
 */
export function liveStreakLength(state: StreakState, todayLocal: LocalDate): number {
  if (state.lastActiveDate === null) return 0;
  const gap = daysBetween(state.lastActiveDate, todayLocal);
  if (gap <= 1) return state.currentLength;
  if (gap === 2 && state.freezesHeld > 0) return state.currentLength;
  return 0;
}
