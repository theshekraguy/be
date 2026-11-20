import { CONTENT_QUALITY } from '../constants.js';

/**
 * `09 §5.2` / `03 AD-6`. The order is stable: easy, then hard, then discrimination.
 * Easy and hard cannot both apply — a rate cannot sit above 0.95 and below 0.35.
 */
export type QualityFlag = 'too_easy' | 'too_hard' | 'non_discriminating';

/** The columns the nightly quality job writes, plus the already-calibrated `a`. */
export interface QualityStats {
  readonly attempts: number;
  readonly correctRate: number | null;
  readonly irtDiscrimination: number | null;
}

/**
 * Which quality problems an exercise is showing.
 *
 * Nothing is flagged under `CONTENT_QUALITY.minAttempts`: a handful of answers is
 * not a signal. A null correct rate is not a rate (SQL `NULL > 0.95` does not match),
 * so it is neither too easy nor too hard. A null discrimination is "not calibrated",
 * not "non-discriminating".
 */
export function qualityFlags(item: QualityStats): QualityFlag[] {
  if (item.attempts < CONTENT_QUALITY.minAttempts) return [];
  const flags: QualityFlag[] = [];
  if (item.correctRate !== null && item.correctRate > CONTENT_QUALITY.tooEasyAbove) {
    flags.push('too_easy');
  }
  if (item.correctRate !== null && item.correctRate < CONTENT_QUALITY.tooHardBelow) {
    flags.push('too_hard');
  }
  if (
    item.irtDiscrimination !== null &&
    item.irtDiscrimination < CONTENT_QUALITY.minDiscrimination
  ) {
    flags.push('non_discriminating');
  }
  return flags;
}
