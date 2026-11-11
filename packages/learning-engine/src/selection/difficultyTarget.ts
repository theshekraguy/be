import { C } from '../constants.js';

/**
 * The difficulty target — `07 §5.1`.
 *
 * Aim for 85% expected success (band 80–88%). High enough to feel competent and keep
 * going, low enough to produce retrieval difficulty and real learning. Too easy and
 * the learner is bored *and* learns little; too hard and they quit.
 */
export const TARGET_SUCCESS = C.selection.targetSuccess;

/** Inverts the 2PL: what item difficulty yields the target success for this θ? */
export function targetDifficulty(theta: number, a = 1.0, target = TARGET_SUCCESS): number {
  return theta - Math.log(target / (1 - target)) / a;
}

/** Whether in-session accuracy is inside the band (`07 §5.4`). */
export function accuracyVerdict(accuracy: number): 'too_easy' | 'on_target' | 'too_hard' {
  if (accuracy > C.selection.successBandHigh) return 'too_easy';
  if (accuracy < C.selection.successBandLow) return 'too_hard';
  return 'on_target';
}

/**
 * Within-session adaptation — `07 §5.4`. Tracks rolling accuracy over the last five
 * answered items and shifts the tier, capped at ±2 from baseline.
 */
export const TIER_SHIFT_CAP = 2;
export const ROLLING_WINDOW = 5;

export interface SessionAdaptation {
  readonly tierShift: number;
  /** `07 §5.4`: auto-show the simpler tier-2 explanation when accuracy collapses. */
  readonly showSimplerExplanation: boolean;
  /** Stop escalating and finish on items the learner can get right. */
  readonly endChallengeEscalation: boolean;
}

export function adaptWithinSession(
  recentOutcomes: readonly boolean[],
  currentShift: number,
  consecutiveWrongOverall: number,
): SessionAdaptation {
  const window = recentOutcomes.slice(-ROLLING_WINDOW);
  const accuracy = window.length === 0 ? 1 : window.filter(Boolean).length / window.length;

  let tierShift = currentShift;
  if (window.length >= ROLLING_WINDOW) {
    if (accuracy > 0.95) tierShift = Math.min(TIER_SHIFT_CAP, currentShift + 1);
    else if (accuracy < 0.6) tierShift = Math.max(-TIER_SHIFT_CAP, currentShift - 1);
  }

  return {
    tierShift,
    showSimplerExplanation: window.length >= ROLLING_WINDOW && accuracy < 0.6,
    // Three wrong in a row ends the escalation for this session. The last item of a
    // session should be one the learner gets right: ending on failure measurably
    // reduces next-day return (`07 §5.4`).
    endChallengeEscalation: consecutiveWrongOverall >= 3,
  };
}
