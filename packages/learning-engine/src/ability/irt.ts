import { C } from '../constants.js';

/**
 * Ability estimation — `07 §4`. A 2-parameter logistic (2PL) model.
 *
 * ⚠️ `20 §6.2`: the item parameters are UNCALIBRATED at launch. Every
 * `irt_difficulty` is a guess until there are ~200 responses per item, which is why
 * v0.1's placement test is fixed rather than adaptive — adaptivity over guessed
 * parameters is theatre. These functions ship anyway, because the moment v0.1's data
 * exists, `07 §4.4`'s calibration job turns them on.
 */

/** P(correct | θ, a, b). */
export function pCorrect(theta: number, difficulty: number, discrimination = 1): number {
  return 1 / (1 + Math.exp(-discrimination * (theta - difficulty)));
}

export function clampTheta(theta: number): number {
  return Math.min(C.ability.thetaMax, Math.max(C.ability.thetaMin, theta));
}

/** The learner's current estimate: the point estimate and its uncertainty. */
export interface Ability {
  readonly theta: number;
  /** Standard error. `07 §4.3` starts a placement at SE 1.2. */
  readonly se: number;
}

export interface ThetaUpdate extends Ability {
  /** How far θ has moved this session, so the ±0.35 cap can span items. */
  readonly sessionDelta: number;
  readonly clampedByRange: boolean;
  readonly clampedBySession: boolean;
  /** True where a guardrail suppressed the update entirely. */
  readonly skipped: boolean;
}

/** `07 §4.3`: a fresh learner starts here. */
export const PRIOR: Ability = { theta: -1.0, se: 1.2 };

/** `07 §4.2`: stability against streaks of luck. */
export const DAMP = C.ability.damp;

/** An uncalibrated item contributes at HALF weight until it has data (`07 §4.2`). */
export const UNCALIBRATED_WEIGHT = 0.5;

export interface ScoredItem {
  readonly difficulty: number;
  /** `null` or absent is treated as 1.0 at half weight until calibrated. */
  readonly discrimination?: number | null;
}

export interface UpdateContext {
  /** `07 §4.2`: an item answered after a hint does not update θ. */
  readonly usedHint?: boolean;
  /** `07 §4.2`: an item seen in the last 14 days measures memorisation, not ability. */
  readonly daysSinceLastSeen?: number | null;
}

/** `07 §4.2`: within this window a repeat is recall, not evidence of ability. */
export const RECENT_EXPOSURE_DAYS = 14;

/**
 * Online θ update after one scored item — `07 §4.2`, a damped Newton–Raphson step on
 * maximum likelihood **with a Bayesian prior**.
 *
 * The prior precision in the denominator is the load-bearing part, and it is easy to
 * drop by mistake. Dividing by Fisher information alone makes a single 50/50 item
 * move θ by 1.7, which saturates the ±0.35 session cap on the FIRST item — so every
 * session would ratchet θ by exactly ±0.35 regardless of how many items were
 * answered or how informative they were, and the estimate would carry no
 * information at all. With the prior included, a typical item moves θ by ~0.3 and an
 * uninformative one barely moves it. (A unit test caught this; the comment is here so
 * it does not come back.)
 *
 * Three guardrails from `07 §4.2`, all of which suppress or weaken the update rather
 * than letting a bad signal through:
 *   - a hinted answer does not update θ at all
 *   - an item seen within 14 days does not update θ (memorisation, not ability)
 *   - an uncalibrated item contributes at half weight (`20 §6.2`: at launch that is
 *     every item, which is why v0.1's placement is fixed rather than adaptive)
 */
export function updateTheta(
  prior: Ability,
  sessionDeltaSoFar: number,
  item: ScoredItem,
  correct: boolean,
  ctx: UpdateContext = {},
): ThetaUpdate {
  const unchanged = (): ThetaUpdate => ({
    theta: prior.theta,
    se: prior.se,
    sessionDelta: sessionDeltaSoFar,
    clampedByRange: false,
    clampedBySession: false,
    skipped: true,
  });

  if (ctx.usedHint === true) return unchanged();
  const seen = ctx.daysSinceLastSeen;
  if (seen !== null && seen !== undefined && seen < RECENT_EXPOSURE_DAYS) return unchanged();

  const calibrated = item.discrimination !== null && item.discrimination !== undefined;
  const a = calibrated ? (item.discrimination as number) : 1.0;
  const weight = calibrated ? 1 : UNCALIBRATED_WEIGHT;

  const p = pCorrect(prior.theta, item.difficulty, a);
  const info = a * a * p * (1 - p) * weight;
  const priorPrecision = 1 / (prior.se * prior.se);
  const score = a * ((correct ? 1 : 0) - p) * weight;
  const newPrecision = priorPrecision + info;
  const step = DAMP * (score / newPrecision);

  const roomLeft = Math.max(0, C.ability.maxSessionDelta - Math.abs(sessionDeltaSoFar));
  const limited = Math.sign(step) * Math.min(Math.abs(step), roomLeft);

  const beforeRange = prior.theta + limited;
  const theta = clampTheta(beforeRange);

  return {
    theta,
    // SE tightens whenever evidence arrives, even if the point estimate was capped.
    se: Math.sqrt(1 / newPrecision),
    sessionDelta: sessionDeltaSoFar + (theta - prior.theta),
    clampedByRange: theta !== beforeRange,
    clampedBySession: Math.abs(limited) < Math.abs(step),
    skipped: false,
  };
}

/** Standard error of a θ estimate from the items answered — `07 §4.3`. */
export function standardError(
  theta: number,
  items: readonly { difficulty: number; discrimination?: number }[],
): number {
  let information = 0;
  for (const item of items) {
    const a = item.discrimination ?? 1;
    const p = pCorrect(theta, item.difficulty, a);
    information += a * a * p * (1 - p);
  }
  return information > 0 ? 1 / Math.sqrt(information) : Infinity;
}

/** `07 §4.5`: overall θ, weighted by how much evidence each skill has. */
export function overallTheta(
  perSkill: readonly { theta: number; observations: number }[],
): number {
  const measured = perSkill.filter((s) => s.observations > 0);
  if (measured.length === 0) return 0;
  const totalWeight = measured.reduce((sum, s) => sum + s.observations, 0);
  const weighted = measured.reduce((sum, s) => sum + s.theta * s.observations, 0);
  return clampTheta(weighted / totalWeight);
}
