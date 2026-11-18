import { C } from '../constants.js';

/**
 * Short-answer acceptance — `07 §15.1` AQ4.
 *
 * Length is code points, the unit `levenshtein` already counts (`docs/24 §6`).
 * Grapheme segmentation would disagree with that distance, so it is not used.
 */

/** Code-point length of a string the matcher has already normalised. */
export function codePointLength(s: string): number {
  return [...s].length;
}

/**
 * Whether this pair is a typo. Distance 0 is exact and is decided earlier.
 *
 * A target of at most `C.scoring.shortAnswerMaxChars` code points accepts
 * exactly one edit, whatever the similarity. A longer target uses `threshold`
 * (`07 §3.3` is 0.85, `07 §3.4` is 0.82).
 */
export function isTypoEdit(
  distance: number,
  similarity: number,
  targetCodePoints: number,
  threshold: number,
): boolean {
  // GQ14: a 1- or 2-letter target is exact-only; one edit there is another word.
  if (targetCodePoints < C.scoring.shortAnswerMinChars) return false;
  if (targetCodePoints <= C.scoring.shortAnswerMaxChars) return distance === 1;
  return similarity >= threshold;
}
