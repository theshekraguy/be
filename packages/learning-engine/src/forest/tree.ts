import { C, SPECIES_ORDER, type Species } from '../constants.js';

/** Tree stages and continuous growth — `07 §13.2`. */

export const STAGE_THRESHOLDS = C.forest.stageThresholds;
export { SPECIES_ORDER };
export type { Species };

export interface TreeVisual {
  /** 0..5. Stage 5 is complete. */
  readonly stage: number;
  /** Progress through the current stage, 0..1 — this is what makes growth continuous. */
  readonly within: number;
  readonly scale: number;
  readonly leafCount: number;
  readonly fishCount: number;
  readonly complete: boolean;
}

export const MAX_STAGE = STAGE_THRESHOLDS.length - 1;

/**
 * The sprite scale for a stage and the progress through it (`07 §13.2`). One curve,
 * shared by `treeVisual` and the forest scene, which only has `stage` and `within`.
 */
export function treeScale(stage: number, within: number): number {
  const s = Number.isFinite(stage) ? Math.max(0, Math.min(MAX_STAGE, stage)) : 0;
  const w = Number.isFinite(within) ? Math.max(0, Math.min(1, within)) : 0;
  const g = C.forest.growthScale;
  return g.base + s * g.perStage + w * g.perWithin;
}

/**
 * The visual state of a tree at a given GP. Derived, so it can never disagree with
 * the ledger.
 *
 * At the 110 GP/day cap a tree completes in ~24 days; at a realistic 55–65 GP/day,
 * ~44 days. That is the intended rhythm — roughly one tree per six weeks — and
 * `07 §15` GQ3 calls it "the single highest-leverage tuning parameter in the product".
 */
export function treeVisual(gp: number): TreeVisual {
  const safeGp = Math.max(0, gp);
  const stage = Math.min(MAX_STAGE, STAGE_THRESHOLDS.filter((t) => safeGp >= t).length - 1);
  const lo = STAGE_THRESHOLDS[stage] ?? 0;
  const hi = STAGE_THRESHOLDS[stage + 1] ?? lo + 1400;
  const within = Math.max(0, Math.min(1, (safeGp - lo) / (hi - lo)));

  return {
    stage,
    within,
    scale: treeScale(stage, within),
    leafCount: Math.round(6 + stage * 22 + within * 20),
    fishCount: Math.min(9, Math.floor(stage * 1.6 + within * 2)),
    complete: stage >= MAX_STAGE,
  };
}

/** GP needed for the next stage, or `null` on a complete tree. */
export function gpToNextStage(gp: number): number | null {
  const { stage } = treeVisual(gp);
  if (stage >= MAX_STAGE) return null;
  const next = STAGE_THRESHOLDS[stage + 1];
  return next === undefined ? null : Math.max(0, next - Math.max(0, gp));
}

/** Did this award cross a stage boundary? Drives the stage-up celebration and 20 pearls. */
export function crossedStage(gpBefore: number, gpAfter: number): boolean {
  return treeVisual(gpAfter).stage > treeVisual(gpBefore).stage;
}

/** The species of the n-th tree, 1-based. v0.1 authors hijol only (`20 §3.3`). */
export function speciesForOrdinal(ordinal: number): Species {
  const index = Math.min(SPECIES_ORDER.length - 1, Math.max(0, ordinal - 1));
  return SPECIES_ORDER[index] as Species;
}
