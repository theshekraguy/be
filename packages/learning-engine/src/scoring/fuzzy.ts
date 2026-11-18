import { levenshtein, similarity } from './levenshtein.js';
import { normalizeEn } from './normalise.js';
import { codePointLength, isTypoEdit } from './shortAnswer.js';
import type { MatchResult } from './types.js';

/**
 * English fuzzy matching — `07 §3.3`, and the short-answer rule in `07 §15.1` AQ4.
 *
 * A `typo` match is **correct**, but it maps to FSRS `HARD`, never `EASY`, and it
 * does **not** cost a heart. That combination is the whole design: the learner is not
 * punished for a slip, and the scheduler is not told their memory is stronger than it
 * is.
 */
export const EN_FUZZY_THRESHOLD = 0.85;

export function fuzzyMatch(
  given: string,
  targets: readonly string[],
  threshold = EN_FUZZY_THRESHOLD,
): MatchResult {
  if (targets.length === 0) return { ok: false, kind: 'wrong' };

  const g = normalizeEn(given);
  if (g.length === 0) return { ok: false, kind: 'wrong' };

  for (const t of targets) {
    if (normalizeEn(t) === g) return { ok: true, kind: 'exact' };
  }

  // Each target is judged on its own length. The closest string can be a long
  // target that misses the threshold while a shorter one is a single edit.
  let bestTypo: { target: string; similarity: number } | null = null;
  let bestSimilarity = -1;
  for (const t of targets) {
    const norm = normalizeEn(t);
    const distance = levenshtein(g, norm);
    const score = similarity(g, norm);
    if (score > bestSimilarity) bestSimilarity = score;
    if (!isTypoEdit(distance, score, codePointLength(norm), threshold)) continue;
    if (bestTypo === null || score > bestTypo.similarity) {
      bestTypo = { target: t, similarity: score };
    }
  }

  if (bestTypo !== null) {
    return { ok: true, kind: 'typo', similarity: bestTypo.similarity, corrected: bestTypo.target };
  }
  return { ok: false, kind: 'wrong', similarity: bestSimilarity };
}

/** Normalised exact, for `fill_blank` and `word_form` (`07 §3.2`). */
export function exactMatch(given: string, targets: readonly string[]): MatchResult {
  const g = normalizeEn(given);
  for (const t of targets) {
    if (normalizeEn(t) === g) return { ok: true, kind: 'exact' };
  }
  return { ok: false, kind: 'wrong' };
}
