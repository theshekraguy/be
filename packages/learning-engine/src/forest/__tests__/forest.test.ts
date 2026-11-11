import { describe, expect, it } from 'vitest';
import { C, FOREST_SCORE, GP_WEIGHTS } from '../../constants.js';
import { EMPTY_DAY, computeDailyGp, gpHeadroom, sumGpEvents } from '../gp.js';
import {
  MAX_STAGE,
  STAGE_THRESHOLDS,
  crossedStage,
  gpToNextStage,
  speciesForOrdinal,
  treeVisual,
} from '../tree.js';
import { VIGOUR_FLOOR, daysToFullVigour, recoverVigour, wiltVigour } from '../wilt.js';
import { forestScore } from '../forestScore.js';

describe('computeDailyGp — 07 §13.1', () => {
  it('weights a matured word above every other repeatable action', () => {
    // A matured word is the only honest evidence of learning the product has
    // (20 §9), so it outweighs anything a learner can do repeatedly. The two heavier
    // weights are one-off gates, not daily actions: a checkpoint (15) happens once
    // per unit and a milestone exam (60) once per band.
    const repeatable = [
      'lesson',
      'perfect_lesson',
      'review',
      'speaking',
      'writing',
      'daily_goal',
      'all_quests',
      'streak',
    ] as const;
    for (const k of repeatable) {
      expect(GP_WEIGHTS.word_matured, k).toBeGreaterThan(GP_WEIGHTS[k]);
    }
    expect(GP_WEIGHTS.checkpoint).toBeGreaterThan(GP_WEIGHTS.word_matured);
    expect(GP_WEIGHTS.milestone_exam).toBeGreaterThan(GP_WEIGHTS.checkpoint);
  });

  it('awards nothing for an empty day', () => {
    expect(computeDailyGp(EMPTY_DAY, 0).awarded).toBe(0);
  });

  it('sums the documented weights', () => {
    const award = computeDailyGp(
      { ...EMPTY_DAY, lessons: 2, wordsMatured: 1, dailyGoalMet: true },
      0,
    );
    expect(award.raw).toBe(2 * GP_WEIGHTS.lesson + GP_WEIGHTS.word_matured + GP_WEIGHTS.daily_goal);
  });

  it('caps reviews so taps cannot substitute for study', () => {
    const award = computeDailyGp({ ...EMPTY_DAY, reviews: 500 }, 0);
    expect(award.breakdown.review).toBe(C.gp.subCaps.review * GP_WEIGHTS.review);
  });

  it('caps speaking and writing, the expensive ones', () => {
    const a = computeDailyGp({ ...EMPTY_DAY, speakingScored70Plus: 99, writingScored: 99 }, 0);
    expect(a.breakdown.speaking).toBe(C.gp.subCaps.speaking * GP_WEIGHTS.speaking);
    expect(a.breakdown.writing).toBe(C.gp.subCaps.writing * GP_WEIGHTS.writing);
  });

  it('reports the raw figure so the UI can honestly say "today’s cap reached"', () => {
    const award = computeDailyGp({ ...EMPTY_DAY, lessons: 40 }, 0);
    expect(award.capped).toBe(true);
    expect(award.raw).toBeGreaterThan(award.awarded);
    expect(award.awarded).toBe(C.gp.dailyCap);
  });

  it('reports headroom and never a negative one', () => {
    expect(gpHeadroom(0)).toBe(C.gp.dailyCap);
    expect(gpHeadroom(C.gp.dailyCap + 50)).toBe(0);
    expect(gpHeadroom(-10)).toBe(C.gp.dailyCap);
  });

  it('floors a ledger sum at zero even with a negative correction row (I4)', () => {
    // A correcting row is how a wrong value is fixed, since the ledger is append-only.
    expect(sumGpEvents([{ amount: 50 }, { amount: -20 }])).toBe(30);
    expect(sumGpEvents([{ amount: 10 }, { amount: -500 }])).toBe(0);
    expect(sumGpEvents([])).toBe(0);
  });
});

describe('treeVisual — 07 §13.2', () => {
  it('has six stages', () => {
    expect(STAGE_THRESHOLDS).toHaveLength(6);
    expect(MAX_STAGE).toBe(5);
  });

  it('places each threshold at the start of its stage', () => {
    STAGE_THRESHOLDS.forEach((gp, stage) => {
      expect(treeVisual(gp).stage, `gp ${gp}`).toBe(stage);
      expect(treeVisual(gp).within).toBe(0);
    });
  });

  it('completes at the last threshold', () => {
    expect(treeVisual(2600).complete).toBe(true);
    expect(treeVisual(2599).complete).toBe(false);
    expect(treeVisual(999_999).stage).toBe(MAX_STAGE);
  });

  it('treats negative GP as zero rather than producing a negative stage', () => {
    expect(treeVisual(-500)).toEqual(treeVisual(0));
  });

  it('interpolates within a stage, which is what makes growth continuous', () => {
    expect(treeVisual(130).within).toBeCloseTo((130 - 60) / (200 - 60), 6);
  });

  it('reports the GP to the next stage, and null when complete', () => {
    expect(gpToNextStage(0)).toBe(60);
    expect(gpToNextStage(59)).toBe(1);
    expect(gpToNextStage(2600)).toBeNull();
  });

  it('detects a stage crossing, which drives the celebration and 20 pearls', () => {
    expect(crossedStage(59, 60)).toBe(true);
    expect(crossedStage(60, 61)).toBe(false);
    expect(crossedStage(0, 2600)).toBe(true);
  });

  it('completes a tree in about six weeks at a realistic daily rate', () => {
    // 07 §15 GQ3 calls this the highest-leverage tuning parameter in the product.
    const total = STAGE_THRESHOLDS[MAX_STAGE] as number;
    expect(Math.ceil(total / C.gp.dailyCap)).toBe(24); // at the cap
    expect(Math.ceil(total / 60)).toBeGreaterThanOrEqual(40); // realistically
    expect(Math.ceil(total / 60)).toBeLessThanOrEqual(50);
  });

  it('assigns species in the documented order, clamping past the last', () => {
    expect(speciesForOrdinal(1)).toBe('hijol');
    expect(speciesForOrdinal(2)).toBe('koroch');
    expect(speciesForOrdinal(4)).toBe('bot');
    expect(speciesForOrdinal(99)).toBe('bot');
    expect(speciesForOrdinal(0)).toBe('hijol');
  });
});

describe('wilt — 07 §13.3, the clearest expression of I4', () => {
  it('follows the documented curve', () => {
    expect(wiltVigour(0, false, false)).toBe(100);
    expect(wiltVigour(1, false, false)).toBe(95);
    expect(wiltVigour(3, false, false)).toBe(80);
    expect(wiltVigour(7, false, false)).toBe(60);
    expect(wiltVigour(14, false, false)).toBe(45);
    expect(wiltVigour(15, false, false)).toBe(VIGOUR_FLOOR);
  });

  it('never drops below the floor, so the tree never dies', () => {
    // A learner who returns after a fortnight must find their forest intact and
    // looking sorry for itself, not gone.
    expect(wiltVigour(10_000, false, false)).toBe(VIGOUR_FLOOR);
    expect(VIGOUR_FLOOR).toBe(40);
  });

  it('recovers 10 points per active day', () => {
    expect(recoverVigour(40)).toBe(50);
    expect(recoverVigour(95)).toBe(100);
    expect(recoverVigour(100)).toBe(100);
  });

  it('lifts a sub-floor value to the floor before recovering', () => {
    expect(recoverVigour(0)).toBe(50);
  });

  it('reports the days back to full', () => {
    expect(daysToFullVigour(100)).toBe(0);
    expect(daysToFullVigour(40)).toBe(6);
    expect(daysToFullVigour(95)).toBe(1);
  });
});

describe('forestScore — 07 §13.4, the number learners share', () => {
  it('is zero for an empty forest', () => {
    expect(forestScore({ trees: [], totalMaturedWords: 0 })).toBe(0);
  });

  it('counts only sealed trees at full weight', () => {
    const tree = { species: 'hijol' as const, stage: 5, gp: 2600 };
    const sealed = forestScore({ trees: [{ ...tree, sealed: true }], totalMaturedWords: 0 });
    const unsealed = forestScore({ trees: [{ ...tree, sealed: false }], totalMaturedWords: 0 });
    expect(sealed).toBeGreaterThan(unsealed);
    expect(unsealed).toBe(0);
  });

  it('weights a later species higher, so a late tree is worth more', () => {
    const base = { stage: 5, sealed: true, gp: 2600 };
    const hijol = forestScore({ trees: [{ ...base, species: 'hijol' }], totalMaturedWords: 0 });
    const bot = forestScore({ trees: [{ ...base, species: 'bot' }], totalMaturedWords: 0 });
    expect(bot).toBeGreaterThan(hijol);
    expect(FOREST_SCORE.speciesWeight.bot).toBeGreaterThan(FOREST_SCORE.speciesWeight.hijol);
  });

  it('counts the active tree at a tenth of its GP, so the number moves daily', () => {
    expect(forestScore({ trees: [], activeTree: { gp: 500 }, totalMaturedWords: 0 })).toBe(5);
  });

  it('counts matured words, which is the part that cannot be bought (D11)', () => {
    expect(forestScore({ trees: [], totalMaturedWords: 100 })).toBe(10);
  });

  it('clamps an out-of-range stage rather than reading past the weight table', () => {
    const score = forestScore({
      trees: [{ species: 'hijol', stage: 99, sealed: true, gp: 0 }],
      totalMaturedWords: 0,
    });
    expect(Number.isFinite(score)).toBe(true);
    expect(score).toBe(FOREST_SCORE.stageWeight[MAX_STAGE]);
  });

  it('ignores a negative word count', () => {
    expect(forestScore({ trees: [], totalMaturedWords: -500 })).toBe(0);
  });
});
