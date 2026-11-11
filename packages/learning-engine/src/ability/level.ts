import type { Band } from './types.js';

/**
 * The hilsha rank insignia — `04 §1.2.2`, `07 §4.7`.
 *
 * DERIVED, never stored, so the badge cannot drift out of sync with the band.
 *
 * D18: it tracks `band`, not XP. XP is grindable, band is ability-gated, and the
 * whole value of "বড় ইলিশ" is that it cannot be farmed — reaching it means earning
 * the app's own name as a title.
 */
export type HilshaRank = 1 | 2 | 3 | 4;

export const RANK_NAME_KEYS = ['rank.jatka', 'rank.kishor', 'rank.purno', 'rank.boro'] as const;
export type RankNameKey = (typeof RANK_NAME_KEYS)[number];

export interface RankBadge {
  readonly rank: HilshaRank;
  readonly nameKey: RankNameKey;
  /** The sub-level, so the badge moves 15 times rather than 4 (D18). */
  readonly pips: number;
  readonly pipsOf: 5;
}

export function hilshaRank(band: Band, subLevel: number, highestReached?: HilshaRank): HilshaRank {
  const current: HilshaRank =
    band === 'advanced'
      ? 4
      : band === 'medium'
        ? 3
        : subLevel >= 3
          ? 2 // Beginner 3–5
          : 1; // pre-placement, Beginner 1–2

  // I4: the rank never goes down. Hold the highest stage ever reached.
  return Math.max(current, highestReached ?? 1) as HilshaRank;
}

export function rankBadge(band: Band, subLevel: number, highestReached?: HilshaRank): RankBadge {
  const rank = hilshaRank(band, subLevel, highestReached);
  return {
    rank,
    nameKey: RANK_NAME_KEYS[rank - 1] as RankNameKey,
    pips: subLevel,
    pipsOf: 5,
  };
}
