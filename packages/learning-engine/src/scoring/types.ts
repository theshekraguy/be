/** How an answer matched. Everything but `wrong` and `unscored` counts as correct. */
export type MatchKind =
  | 'exact'
  /** Within the fuzzy threshold. Correct, but maps to FSRS HARD and costs no heart. */
  | 'typo'
  /** A Bangla equivalence-class variant. Correct; the UI may note the spelling. */
  | 'spelling'
  /** Romanised input that transliterated to the target. Correct. */
  | 'transliterated'
  /** Partial credit, for the per-part and sequence strategies. */
  | 'partial'
  | 'wrong'
  /** Speech or writing scoring was unavailable. `20 §4`: never costs a heart. */
  | 'unscored';

export interface MatchResult {
  readonly ok: boolean;
  readonly kind: MatchKind;
  /** Normalised Levenshtein similarity, where a fuzzy pass ran. */
  readonly similarity?: number;
  /** The accepted target, so the UI can show "প্রায় ঠিক — বানান দেখো". */
  readonly corrected?: string;
  /** For `partial`: the fraction earned, 0..1. */
  readonly score?: number;
}
