import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { C, PEARLS } from '../../constants.js';
import { STAGE_THRESHOLDS } from '../../forest/tree.js';
import { addDays } from '../../timing/localDay.js';
import { reviewReward, type ReviewRewardInput } from '../reviewReward.js';
import { EMPTY_STREAK } from '../streak.js';

const T0 = Date.parse('2026-11-18T12:00:00Z');
const TODAY = '2026-11-18';

function input(over: Partial<ReviewRewardInput> = {}): ReviewRewardInput {
  return {
    correct: true,
    wordNewlyMatured: false,
    today: TODAY,
    nowMs: T0,
    day: { xp: 0, lessons: 0, reviews: 0, gpAwarded: 0, goalXp: C.goals.regular },
    streak: {
      ...EMPTY_STREAK,
      currentLength: 3,
      longestLength: 3,
      lastActiveDate: addDays(TODAY, -1),
    },
    onVacation: false,
    treeGpBefore: 0,
    ...over,
  };
}

describe('reviewReward — GQ13 XP', () => {
  it('pays 2 XP for a correct review and nothing for a wrong one', () => {
    expect(reviewReward(input()).xp).toBe(C.xp.perCorrect);
    expect(reviewReward(input({ correct: false })).xp).toBe(0);
  });
});

describe('reviewReward — GP (07 §13.1)', () => {
  it('pays 1 GP per review, right or wrong, while the 30/day sub-cap has room', () => {
    expect(reviewReward(input()).gp.breakdown.review).toBe(1);
    expect(reviewReward(input({ correct: false })).gp.breakdown.review).toBe(1);
    expect(
      reviewReward(input({ day: { ...input().day, reviews: C.gp.subCaps.review } })).gp.breakdown
        .review,
    ).toBe(0);
  });

  it('pays 12 GP for a word newly in a journal', () => {
    expect(reviewReward(input({ wordNewlyMatured: true })).gp.breakdown.word_matured).toBe(12);
  });

  it('respects the daily cap', () => {
    const r = reviewReward(
      input({ wordNewlyMatured: true, day: { ...input().day, gpAwarded: C.gp.dailyCap - 3 } }),
    );
    expect(r.gp.awarded).toBe(3);
    expect(r.gpRows.reduce((s, x) => s + x.amount, 0)).toBe(3);
  });
});

describe('reviewReward — streak (07 §9.3)', () => {
  it('does not qualify the day on the first four reviews', () => {
    const r = reviewReward(input({ day: { ...input().day, reviews: 3 } }));
    expect(r.streakExtendedNow).toBe(false);
    expect(r.gp.breakdown.streak).toBe(0);
  });

  it('qualifies the day on the fifth review and pays the streak GP once', () => {
    const r = reviewReward(input({ day: { ...input().day, reviews: 4 } }));
    expect(r.streakExtendedNow).toBe(true);
    expect(r.streak.currentLength).toBe(4);
    expect(r.gp.breakdown.streak).toBe(4);
  });

  it('qualifies the day when a lesson was already completed today', () => {
    expect(reviewReward(input({ day: { ...input().day, lessons: 1 } })).streakExtendedNow).toBe(
      true,
    );
  });

  it('pays a first-ever milestone (GQ17)', () => {
    const r = reviewReward(
      input({
        day: { ...input().day, reviews: 4 },
        streak: { ...input().streak, currentLength: 6, longestLength: 6 },
      }),
    );
    expect(r.pearls).toContainEqual({ reason: 'streak_milestone', amount: 25 });
  });
});

describe('reviewReward — goal and tree', () => {
  it('marks the goal met on the review that crosses it, once', () => {
    const r = reviewReward(input({ day: { ...input().day, xp: 49 } }));
    expect(r.goal).toMatchObject({ met: true, metNow: true });
    expect(r.pearls).toContainEqual({ reason: 'daily_goal', amount: PEARLS.dailyGoalMet });
    expect(reviewReward(input({ day: { ...input().day, xp: 60 } })).goal.metNow).toBe(false);
  });

  it('pays stage pearls when a review crosses a stage', () => {
    const r = reviewReward(input({ treeGpBefore: (STAGE_THRESHOLDS[1] ?? 0) - 1 }));
    expect(r.tree.stagesReached).toEqual([1]);
  });
});

describe('reviewReward — 11 §8.2 properties', () => {
  const arb = fc.record({
    correct: fc.boolean(),
    wordNewlyMatured: fc.boolean(),
    xp: fc.nat(300),
    lessons: fc.nat(4),
    reviews: fc.nat(60),
    gpAwarded: fc.nat(130),
    treeGpBefore: fc.nat(4000),
  });
  type Drawn = typeof arb extends fc.Arbitrary<infer T> ? T : never;
  const toInput = (a: Drawn) =>
    input({
      correct: a.correct,
      wordNewlyMatured: a.wordNewlyMatured,
      day: { xp: a.xp, lessons: a.lessons, reviews: a.reviews, gpAwarded: a.gpAwarded, goalXp: 50 },
      treeGpBefore: a.treeGpBefore,
    });

  it('never awards a negative amount and the rows sum to the totals', () => {
    fc.assert(
      fc.property(arb, (a) => {
        const r = reviewReward(toInput(a));
        expect(r.xp).toBeGreaterThanOrEqual(0);
        for (const row of [...r.gpRows, ...r.pearls]) expect(row.amount).toBeGreaterThan(0);
        expect(r.gpRows.reduce((s, x) => s + x.amount, 0)).toBe(r.gp.awarded);
        expect(r.tree.gpAfter - r.tree.gpBefore).toBe(r.gp.awarded);
      }),
    );
  });

  it('never takes the day past the 110 GP cap', () => {
    fc.assert(
      fc.property(arb, (a) => {
        const r = reviewReward(toInput(a));
        expect(a.gpAwarded + r.gp.awarded).toBeLessThanOrEqual(
          Math.max(a.gpAwarded, C.gp.dailyCap),
        );
      }),
    );
  });

  it('is deterministic', () => {
    fc.assert(
      fc.property(arb, (a) => {
        expect(reviewReward(toInput(a))).toEqual(reviewReward(toInput(a)));
      }),
    );
  });
});
