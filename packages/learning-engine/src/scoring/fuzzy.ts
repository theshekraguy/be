import { normalizeEn } from './normalise.js';
import { similarity } from './levenshtein.js';
import type { MatchResult } from './types.js';

/**
 * English fuzzy matching — `07 §3.3`.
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

  let best: { target: string; score: number } | null = null;
  for (const t of targets) {
    const score = similarity(g, normalizeEn(t));
    if (best === null || score > best.score) best = { target: t, score };
  }

  if (best !== null && best.score >= threshold) {
    return { ok: true, kind: 'typo', similarity: best.score, corrected: best.target };
  }
  return { ok: false, kind: 'wrong', ...(best !== null ? { similarity: best.score } : {}) };
}

/** Normalised exact, for `fill_blank` and `word_form` (`07 §3.2`). */
export function exactMatch(given: string, targets: readonly string[]): MatchResult {
  const g = normalizeEn(given);
  for (const t of targets) {
    if (normalizeEn(t) === g) return { ok: true, kind: 'exact' };
  }
  return { ok: false, kind: 'wrong' };
}
