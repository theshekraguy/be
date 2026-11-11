import { RATINGS, type ExerciseStats, type Outcome, type Rating } from './types.js';

/**
 * Mapping an exercise outcome to an FSRS rating — `07 §2.2`.
 *
 * "The most important product decision in the SRS layer." The learner never sees
 * "Again / Hard / Good / Easy"; the rating is derived from what actually happened.
 */

/** Fallback medians per type, used until an item has its own measured distribution. */
const DEFAULT_MEDIAN_MS: Record<string, number> = {
  mcq_text: 4_500,
  mcq_image: 4_500,
  mcq_audio: 6_000,
  match_pairs: 12_000,
  collocation_pick: 5_000,
  label_image: 9_000,
  tap_build: 14_000,
  order_paragraph: 20_000,
  fill_blank: 8_000,
  fill_blank_multi: 16_000,
  word_form: 7_000,
  type_translate_en: 16_000,
  type_translate_bn: 16_000,
  dictation: 14_000,
  mnemonic_recall: 10_000,
  error_correct: 18_000,
  sentence_transform: 22_000,
  read_passage_q: 30_000,
  listen_track_q: 30_000,
  story_tap: 8_000,
  speak_repeat: 8_000,
  speak_minimal_pair: 6_000,
  speak_answer: 20_000,
  speak_describe: 50_000,
  speak_monologue: 130_000,
  shadow: 12_000,
  write_sentence: 40_000,
  write_paragraph: 180_000,
  write_essay: 600_000,
  adda_turn: 25_000,
};

/** A type we have no median for yet gets a middling one rather than zero. */
const FALLBACK_MEDIAN_MS = 10_000;

export function defaultMedian(type: string): number {
  return DEFAULT_MEDIAN_MS[type] ?? FALLBACK_MEDIAN_MS;
}

export interface ResponseThresholds {
  readonly fastThresholdMs: number;
  readonly slowThresholdMs: number;
}

/**
 * `07 §2.2`: thresholds are PER EXERCISE, derived from the item's own response-time
 * distribution, refreshed nightly. Never global constants — a typing exercise is
 * legitimately slower than a tap, and a global threshold would mark every typed
 * answer "slow" and every tap "fast".
 */
export function thresholds(ex: ExerciseStats): ResponseThresholds {
  const m = ex.medianElapsedMs ?? defaultMedian(ex.type);
  return { fastThresholdMs: m * 0.55, slowThresholdMs: m * 2.2 };
}

export function deriveRating(o: Outcome, t: ResponseThresholds): Rating {
  // A wrong answer is AGAIN regardless of anything else.
  if (!o.correct) return RATINGS.AGAIN;

  // Got it, but only on a retry: the first retrieval failed.
  if (o.attemptNo > 1) return RATINGS.HARD;

  // Needed scaffolding, so unaided recall is unproven.
  if (o.usedHint || o.usedExplain) return RATINGS.HARD;

  // `07 §3.3`: a typo match is correct but maps to HARD, never EASY.
  if (o.typoMatch === true) return RATINGS.HARD;

  // Slow recall is weak recall, even when it lands.
  if (o.elapsedMs > t.slowThresholdMs) return RATINGS.HARD;

  // EASY only on a production type. Getting a 3-option multiple choice right quickly
  // is not evidence of strong memory, and treating it as such inflates intervals and
  // wrecks retention (`07 §2.2`).
  if (o.elapsedMs < t.fastThresholdMs && o.productionType) return RATINGS.EASY;

  return RATINGS.GOOD;
}

/** Convenience: derive from an outcome plus the item's stats in one call. */
export function ratingFor(o: Outcome, ex: ExerciseStats): Rating {
  return deriveRating(o, thresholds(ex));
}
