import { describe, expect, it } from 'vitest';
import { C } from '../../constants.js';
import {
  PRIOR,
  RECENT_EXPOSURE_DAYS,
  UNCALIBRATED_WEIGHT,
  clampTheta,
  overallTheta,
  pCorrect,
  standardError,
  updateTheta,
} from '../irt.js';
import { RANK_NAME_KEYS, hilshaRank, rankBadge } from '../level.js';
import {
  EARLY_STOP_CONSECUTIVE_WRONG,
  PLACEMENT_ITEM_COUNT,
  placeSimple,
} from '../placementSimple.js';

describe('pCorrect — the 2PL model (07 §4.1)', () => {
  it('is 0.5 when ability equals difficulty', () => {
    expect(pCorrect(0, 0)).toBeCloseTo(0.5, 10);
    expect(pCorrect(1.5, 1.5)).toBeCloseTo(0.5, 10);
  });

  it('rises with ability and falls with difficulty', () => {
    expect(pCorrect(2, 0)).toBeGreaterThan(pCorrect(0, 0));
    expect(pCorrect(0, 2)).toBeLessThan(pCorrect(0, 0));
  });

  it('makes discrimination steepen the curve', () => {
    expect(pCorrect(1, 0, 2)).toBeGreaterThan(pCorrect(1, 0, 1));
  });
});

describe('updateTheta — 07 §4.2', () => {
  const item = { difficulty: -1, discrimination: 1 };

  it('includes the PRIOR precision, not Fisher information alone', () => {
    // The bug this guards: dividing by info alone makes one 50/50 item move θ by 1.7,
    // which saturates the ±0.35 session cap on the FIRST item. Every session would
    // then ratchet θ by exactly ±0.35 regardless of how many items were answered or
    // how informative they were, and the estimate would carry no information at all.
    const tight = updateTheta({ theta: -1, se: 0.3 }, 0, item, true);
    const wide = updateTheta({ theta: -1, se: 1.2 }, 0, item, true);
    // A confident prior barely moves; an uncertain one moves a lot.
    expect(Math.abs(tight.theta - -1)).toBeLessThan(Math.abs(wide.theta - -1));
    expect(Math.abs(tight.theta - -1)).toBeLessThan(0.1);
  });

  it('tightens the standard error whenever evidence arrives', () => {
    const u = updateTheta(PRIOR, 0, item, true);
    expect(u.se).toBeLessThan(PRIOR.se);
  });

  it('keeps tightening SE even when the point estimate was capped', () => {
    let a = PRIOR;
    let delta = 0;
    const seen: number[] = [];
    for (let i = 0; i < 5; i++) {
      const u = updateTheta(a, delta, item, true);
      seen.push(u.se);
      a = { theta: u.theta, se: u.se };
      delta = u.sessionDelta;
    }
    for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeLessThan(seen[i - 1]!);
  });

  it('stops being capped once SE is tight — the formula is self-regulating', () => {
    const confident = updateTheta({ theta: -1, se: 0.3 }, 0, item, true);
    expect(confident.clampedBySession).toBe(false);
  });

  it('reports when it clamped by range', () => {
    const u = updateTheta(
      { theta: C.ability.thetaMax, se: 1.2 },
      0,
      { difficulty: -4, discrimination: 1 },
      true,
    );
    expect(u.theta).toBe(C.ability.thetaMax);
    expect(u.clampedByRange).toBe(true);
  });

  it('caps the whole session at ±0.35, not each item (07 §4.2)', () => {
    // Ability does not jump; apparent jumps are usually cheating, guessing, or a
    // mis-calibrated item.
    let a = PRIOR;
    let delta = 0;
    for (let i = 0; i < 20; i++) {
      const u = updateTheta(a, delta, item, true);
      a = { theta: u.theta, se: u.se };
      delta = u.sessionDelta;
    }
    expect(Math.abs(a.theta - PRIOR.theta)).toBeCloseTo(C.ability.maxSessionDelta, 6);
  });

  it('does not update θ after a hint (07 §4.2)', () => {
    const u = updateTheta(PRIOR, 0, item, true, { usedHint: true });
    expect(u.skipped).toBe(true);
    expect(u.theta).toBe(PRIOR.theta);
    expect(u.se).toBe(PRIOR.se);
  });

  it('does not update θ for an item seen in the last 14 days', () => {
    // That measures memorisation, not ability.
    expect(updateTheta(PRIOR, 0, item, true, { daysSinceLastSeen: 0 }).skipped).toBe(true);
    expect(
      updateTheta(PRIOR, 0, item, true, { daysSinceLastSeen: RECENT_EXPOSURE_DAYS - 1 }).skipped,
    ).toBe(true);
    expect(
      updateTheta(PRIOR, 0, item, true, { daysSinceLastSeen: RECENT_EXPOSURE_DAYS }).skipped,
    ).toBe(false);
    expect(updateTheta(PRIOR, 0, item, true, { daysSinceLastSeen: null }).skipped).toBe(false);
  });

  it('gives an uncalibrated item half weight (07 §4.2, and 20 §6.2 at launch)', () => {
    const calibrated = updateTheta({ theta: -1, se: 0.5 }, 0, item, true);
    const uncalibrated = updateTheta({ theta: -1, se: 0.5 }, 0, { difficulty: -1 }, true);
    expect(Math.abs(uncalibrated.theta - -1)).toBeLessThan(Math.abs(calibrated.theta - -1));
    expect(UNCALIBRATED_WEIGHT).toBe(0.5);
  });

  it('treats null and absent discrimination the same way', () => {
    const a = updateTheta({ theta: -1, se: 0.5 }, 0, { difficulty: -1 }, true);
    const b = updateTheta(
      { theta: -1, se: 0.5 },
      0,
      { difficulty: -1, discrimination: null },
      true,
    );
    expect(a.theta).toBeCloseTo(b.theta, 12);
  });

  it('moves up on a correct answer and down on a wrong one', () => {
    expect(updateTheta(PRIOR, 0, item, true).theta).toBeGreaterThan(PRIOR.theta);
    expect(updateTheta(PRIOR, 0, item, false).theta).toBeLessThan(PRIOR.theta);
  });

  it('survives an item far from the learner without dividing by ~zero', () => {
    const u = updateTheta(PRIOR, 0, { difficulty: 50, discrimination: 2 }, true);
    expect(Number.isFinite(u.theta)).toBe(true);
    expect(Number.isFinite(u.se)).toBe(true);
  });

  it('starts a fresh learner at the documented prior (07 §4.3)', () => {
    expect(PRIOR).toEqual({ theta: -1.0, se: 1.2 });
  });
});

describe('standardError — 07 §4.3', () => {
  it('falls as more items are answered', () => {
    const one = standardError(0, [{ difficulty: 0 }]);
    const ten = standardError(0, Array(10).fill({ difficulty: 0 }));
    expect(ten).toBeLessThan(one);
  });

  it('is infinite with no items — an unmeasured learner has no estimate', () => {
    expect(standardError(0, [])).toBe(Infinity);
  });

  it('falls faster with more discriminating items', () => {
    const weak = standardError(0, Array(5).fill({ difficulty: 0, discrimination: 0.5 }));
    const sharp = standardError(0, Array(5).fill({ difficulty: 0, discrimination: 2 }));
    expect(sharp).toBeLessThan(weak);
  });
});

describe('overallTheta — 07 §4.5', () => {
  it('weights each skill by how much evidence it has', () => {
    const t = overallTheta([
      { theta: 2, observations: 100 },
      { theta: -2, observations: 1 },
    ]);
    expect(t).toBeGreaterThan(1.5);
  });

  it('ignores skills with no observations', () => {
    expect(
      overallTheta([
        { theta: 1, observations: 10 },
        { theta: -3, observations: 0 },
      ]),
    ).toBeCloseTo(1, 10);
  });

  it('is zero when nothing has been measured', () => {
    expect(overallTheta([])).toBe(0);
    expect(overallTheta([{ theta: 3, observations: 0 }])).toBe(0);
  });

  it('stays clamped to the range', () => {
    const t = overallTheta([{ theta: 3.5, observations: 10 }]);
    expect(t).toBeLessThanOrEqual(C.ability.thetaMax);
  });
});

describe('clampTheta', () => {
  it('bounds both ends', () => {
    expect(clampTheta(99)).toBe(C.ability.thetaMax);
    expect(clampTheta(-99)).toBe(C.ability.thetaMin);
    expect(clampTheta(0.5)).toBe(0.5);
  });
});

describe('the hilsha rank — 04 §1.2.2, D18', () => {
  it('maps each band to its stage', () => {
    expect(hilshaRank('beginner', 1)).toBe(1); // জাটকা
    expect(hilshaRank('beginner', 3)).toBe(2); // কিশোর ইলিশ
    expect(hilshaRank('medium', 1)).toBe(3); // পূর্ণ ইলিশ
    expect(hilshaRank('advanced', 1)).toBe(4); // বড় ইলিশ
  });

  it('tracks band, not XP, so the title cannot be farmed (D18)', () => {
    // Reaching বড় ইলিশ means earning the app's own name as a title.
    expect(hilshaRank('advanced', 1)).toBe(4);
    expect(hilshaRank('beginner', 5)).toBeLessThan(4);
  });

  it('never goes down from the highest ever reached (I4)', () => {
    expect(hilshaRank('beginner', 1, 4)).toBe(4);
    expect(hilshaRank('medium', 1, 4)).toBe(4);
  });

  it('builds a badge with the right name key and five pips', () => {
    const b = rankBadge('medium', 4);
    expect(b).toEqual({ rank: 3, nameKey: 'rank.purno', pips: 4, pipsOf: 5 });
    expect(RANK_NAME_KEYS).toHaveLength(4);
  });

  it('gives the badge 15 positions, not 4 (D18)', () => {
    // The badge should move often enough to feel like progress.
    const seen = new Set<string>();
    for (const band of ['beginner', 'medium', 'advanced'] as const) {
      for (let sub = 1; sub <= 5; sub++) {
        const b = rankBadge(band, sub);
        seen.add(`${b.rank}-${b.pips}`);
      }
    }
    expect(seen.size).toBe(15);
  });
});

describe('placeSimple — 20 §6.2', () => {
  it('uses 15 fixed items', () => {
    expect(PLACEMENT_ITEM_COUNT).toBe(15);
    expect(placeSimple(Array(15).fill(true)).itemsAnswered).toBe(15);
  });

  it('ignores answers beyond the item count', () => {
    expect(placeSimple(Array(40).fill(true)).itemsAnswered).toBe(15);
  });

  it('places a complete beginner at sub-level 1', () => {
    expect(placeSimple(Array(15).fill(false)).subLevel).toBe(1);
  });

  it('stops after three consecutive wrong', () => {
    expect(EARLY_STOP_CONSECUTIVE_WRONG).toBe(3);
    const r = placeSimple([
      true,
      false,
      false,
      false,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
    expect(r.stoppedEarly).toBe(true);
    expect(r.itemsAnswered).toBe(4);
    expect(r.score).toBe(1);
  });

  it('does not stop on three non-consecutive wrong', () => {
    const r = placeSimple([
      false,
      true,
      false,
      true,
      false,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
    expect(r.stoppedEarly).toBe(false);
    expect(r.itemsAnswered).toBe(15);
  });

  it('reports a theta inside the engine range', () => {
    for (let n = 0; n <= 15; n++) {
      const r = placeSimple(
        Array(n)
          .fill(true)
          .concat(Array(15 - n).fill(false)),
      );
      expect(r.theta).toBeGreaterThanOrEqual(C.ability.thetaMin);
      expect(r.theta).toBeLessThanOrEqual(C.ability.thetaMax);
    }
  });

  it('handles an abandoned test', () => {
    expect(placeSimple([]).itemsAnswered).toBe(0);
    expect(placeSimple([]).band).toBe('beginner');
  });
});
