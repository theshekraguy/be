import { FOREST_SCORE } from '../constants.js';
import type { Species } from '../constants.js';

/**
 * The forest score — `07 §13.4`. The number learners share.
 *
 * D11: trees cannot be bought, skipped or accelerated with money. That is what makes
 * the number mean something, and therefore what makes it worth sharing — a
 * leaderboard of purchases is not a leaderboard.
 */

export interface ScoredTree {
  readonly species: Species;
  readonly stage: number;
  readonly sealed: boolean;
  readonly gp: number;
}

export interface Forest {
  readonly trees: readonly ScoredTree[];
  readonly activeTree?: { readonly gp: number } | undefined;
  readonly totalMaturedWords: number;
}

export function forestScore(f: Forest): number {
  // Only sealed trees count at full weight: a finished tree is the achievement, and
  // the active one is counted separately at a tenth of its GP so the number still
  // moves daily.
  const completed = f.trees
    .filter((t) => t.sealed)
    .reduce((sum, t) => {
      const stage = Math.max(0, Math.min(FOREST_SCORE.stageWeight.length - 1, t.stage));
      return sum + (FOREST_SCORE.stageWeight[stage] ?? 0) * FOREST_SCORE.speciesWeight[t.species];
    }, 0);

  const active = Math.max(0, f.activeTree?.gp ?? 0) / 100;
  const words = Math.max(0, f.totalMaturedWords) / 10;

  return Math.round(completed + active + words);
}
