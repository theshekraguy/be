import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { C, PEARLS } from '../../constants.js';
import { STAGE_THRESHOLDS } from '../../forest/tree.js';
import { addDays } from '../../timing/localDay.js';
import {
  allocateGp,
  completeLesson,
  tallyAnswers,
  type LessonCompletionInput,
} from '../completion.js';
import { EMPTY_STREAK } from '../streak.js';

const T0 = Date.parse('2026-11-18T12:00:00Z');
const TODAY = '2026-11-18';

const answers = (...correct: boolean[]) => correct.map((c) => ({ correct: c }));

function input(over: Partial<LessonCompletionInput> = {}): LessonCompletionInput {
  return {
    answers: answers(true, true, true),
    mode: 'normal',
    wordsNewlyMatured: 0,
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
    dueReviews: 0,
    ...over,
  };
}

describe('tallyAnswers — 07 §9.1 combo', () => {
  it('counts correct answers and mistakes', () => {
    expect(tallyAnswers(answers(true, false, true))).toMatchObject({
      itemsCorrect: 2,
      mistakes: 1,
      maxCombo: 1,
    });
  });

  it('averages 1.0 until the fifth correct in a row', () => {
    expect(tallyAnswers(answers(true, true, true, true)).comboMultiplierAvg).toBe(1);
    // Five in a row: four at 1.0 and the fifth at 1.05.
    expect(tallyAnswers(answers(true, true, true, true, true)).comboMultiplierAvg).toBeCloseTo(
      5.05 / 5,
      10,
    );
  });

  it('resets on a wrong answer', () => {
    const t = tallyAnswers(answers(true, true, true, true, false, true));
    expect(t.maxCombo).toBe(4);
    expect(t.comboMultiplierAvg).toBe(1);
  });

  it('is 1.0, not NaN, with nothing correct', () => {
    expect(tallyAnswers(answers(false, false)).comboMultiplierAvg).toBe(1);
    expect(tallyAnswers([]).comboMultiplierAvg).toBe(1);
  });

  it('reports the multiplier of the run still open', () => {
    // Four at 1.0; the fifth correct steps to 1.05. The wrong answer that follows
    // closes the run, so the answer in progress shows 1.0 again.
    expect(tallyAnswers(answers(true, true, true, true)).currentComboMultiplier).toBe(1);
    expect(tallyAnswers(answers(true, true, true, true, true)).currentComboMultiplier).toBeCloseTo(
      1.05,
      10,
    );
    expect(tallyAnswers(answers(true, true, true, true, true, false)).currentComboMultiplier).toBe(
      1,
    );
    expect(tallyAnswers([]).currentComboMultiplier).toBe(1);
  });
});

describe('completeLesson — XP', () => {
  it('splits XP into lesson, perfect and combo rows that sum to the total', () => {
    const r = completeLesson(input({ answers: answers(...Array<boolean>(8).fill(true)) }));
    expect(r.perfect).toBe(true);
    expect(r.xpRows.map((x) => x.source)).toEqual(['lesson', 'perfect', 'combo']);
    expect(r.xpRows.reduce((s, x) => s + x.amount, 0)).toBe(r.xp.total);
  });

  it('awards first-of-the-day only to the first session of the day', () => {
    expect(completeLesson(input()).xp.firstToday).toBe(C.xp.firstToday);
    expect(completeLesson(input({ day: { ...input().day, lessons: 1 } })).xp.firstToday).toBe(0);
    expect(completeLesson(input({ day: { ...input().day, reviews: 5 } })).xp.firstToday).toBe(0);
  });

  it('gives no perfect bonus after a mistake', () => {
    const r = completeLesson(input({ answers: answers(true, false, true) }));
    expect(r.perfect).toBe(false);
    expect(r.xp.perfect).toBe(0);
    expect(r.xpRows.some((x) => x.source === 'perfect')).toBe(false);
  });
});

describe('completeLesson — the daily goal', () => {
  it('marks the goal met on the lesson that crosses it, once', () => {
    const crossing = completeLesson(input({ day: { ...input().day, xp: 40 } }));
    expect(crossing.goal).toMatchObject({ met: true, metNow: true });

    const after = completeLesson(input({ day: { ...input().day, xp: 60 } }));
    expect(after.goal).toMatchObject({ met: true, metNow: false });
    expect(after.pearls.some((p) => p.reason === 'daily_goal')).toBe(false);
    expect(after.gp.breakdown.daily_goal).toBe(0);
  });
});

describe('completeLesson — streak', () => {
  it('extends the streak on the first qualifying lesson of the day', () => {
    const r = completeLesson(input());
    expect(r.streak.currentLength).toBe(4);
    expect(r.streakExtendedNow).toBe(true);
    expect(r.gp.breakdown.streak).toBe(4);
  });

  it('does not extend twice in a day, and does not award the streak GP twice', () => {
    const r = completeLesson(
      input({ streak: { ...input().streak, lastActiveDate: TODAY, currentLength: 4 } }),
    );
    expect(r.streak.currentLength).toBe(4);
    expect(r.streakExtendedNow).toBe(false);
    expect(r.gp.breakdown.streak).toBe(0);
  });

  it('leaves the streak alone on vacation', () => {
    const r = completeLesson(input({ onVacation: true }));
    expect(r.streak).toEqual(input().streak);
    expect(r.streakExtendedNow).toBe(false);
  });
});

describe('completeLesson — GP and the tree', () => {
  it('awards lesson, perfect and word-matured GP', () => {
    const r = completeLesson(input({ wordsNewlyMatured: 2, day: { ...input().day, lessons: 1 } }));
    expect(r.gp.breakdown).toMatchObject({ lesson: 8, perfect_lesson: 4, word_matured: 24 });
  });

  it('respects the 110/day cap and records what was cut', () => {
    const r = completeLesson(
      input({ wordsNewlyMatured: 5, day: { ...input().day, gpAwarded: 100 } }),
    );
    expect(r.gp.awarded).toBe(10);
    expect(r.gp.capped).toBe(true);
    expect(r.gpRows.reduce((s, x) => s + x.amount, 0)).toBe(10);
    expect(r.gpRows.some((x) => x.cappedFrom !== null)).toBe(true);
  });

  it('pays 20 pearls per stage reached and 150 on completing the tree', () => {
    const one = completeLesson(input({ treeGpBefore: (STAGE_THRESHOLDS[1] ?? 0) - 1 }));
    expect(one.tree.stagesReached).toEqual([1]);
    expect(one.pearls).toContainEqual({ reason: 'tree_stage', amount: PEARLS.treeStageUp });

    const last = completeLesson(input({ treeGpBefore: (STAGE_THRESHOLDS[5] ?? 0) - 1 }));
    expect(last.tree.completedNow).toBe(true);
    expect(last.pearls).toContainEqual({ reason: 'tree_completed', amount: PEARLS.treeCompleted });
  });

  it('keeps recording GP on a full tree without paying for it again (GQ16)', () => {
    const r = completeLesson(input({ treeGpBefore: (STAGE_THRESHOLDS[5] ?? 0) + 500 }));
    expect(r.tree.gpAfter).toBeGreaterThan(r.tree.gpBefore);
    expect(r.tree.stagesReached).toEqual([]);
    expect(r.tree.completedNow).toBe(false);
  });
});

describe('completeLesson — next suggestion (GQ15)', () => {
  it('suggests reviews first, then a lesson until the goal is met, then rest', () => {
    expect(completeLesson(input({ dueReviews: 3 })).nextSuggestion).toBe('review');
    expect(completeLesson(input()).nextSuggestion).toBe('lesson');
    expect(completeLesson(input({ day: { ...input().day, xp: 200 } })).nextSuggestion).toBe('rest');
  });
});

describe('11 §8.2 properties', () => {
  const arbInput = fc.record({
    answers: fc.array(
      fc.boolean().map((c) => ({ correct: c })),
      { minLength: 1, maxLength: 40 },
    ),
    wordsNewlyMatured: fc.nat(12),
    xp: fc.nat(400),
    lessons: fc.nat(6),
    reviews: fc.nat(60),
    gpAwarded: fc.nat(130),
    goalXp: fc.constantFrom(25, 50, 110, 170),
    treeGpBefore: fc.nat(4000),
    dueReviews: fc.nat(50),
  });

  type Drawn = typeof arbInput extends fc.Arbitrary<infer T> ? T : never;
  const toInput = (a: Drawn) =>
    input({
      answers: a.answers,
      wordsNewlyMatured: a.wordsNewlyMatured,
      day: {
        xp: a.xp,
        lessons: a.lessons,
        reviews: a.reviews,
        gpAwarded: a.gpAwarded,
        goalXp: a.goalXp,
      },
      treeGpBefore: a.treeGpBefore,
      dueReviews: a.dueReviews,
    });

  it('never awards a negative amount (I4)', () => {
    fc.assert(
      fc.property(arbInput, (a) => {
        const r = completeLesson(toInput(a));
        for (const row of [...r.xpRows, ...r.gpRows, ...r.pearls]) {
          expect(row.amount).toBeGreaterThan(0);
        }
        expect(r.tree.gpAfter).toBeGreaterThanOrEqual(r.tree.gpBefore);
        expect(r.streak.longestLength).toBeGreaterThanOrEqual(input().streak.longestLength);
      }),
    );
  });

  it('writes ledger rows that sum exactly to the totals it reports', () => {
    fc.assert(
      fc.property(arbInput, (a) => {
        const r = completeLesson(toInput(a));
        expect(r.xpRows.reduce((s, x) => s + x.amount, 0)).toBe(r.xp.total);
        expect(r.gpRows.reduce((s, x) => s + x.amount, 0)).toBe(r.gp.awarded);
        expect(r.tree.gpAfter - r.tree.gpBefore).toBe(r.gp.awarded);
      }),
    );
  });

  it('never takes the day past the 110 GP cap', () => {
    fc.assert(
      fc.property(arbInput, (a) => {
        const r = completeLesson(toInput(a));
        expect(a.gpAwarded + r.gp.awarded).toBeLessThanOrEqual(
          Math.max(a.gpAwarded, C.gp.dailyCap),
        );
      }),
    );
  });

  it('is deterministic: the same inputs give the same decision', () => {
    fc.assert(
      fc.property(arbInput, (a) => {
        expect(completeLesson(toInput(a))).toEqual(completeLesson(toInput(a)));
      }),
    );
  });

  it('allocates any GP award into rows that sum to it, in a fixed order', () => {
    fc.assert(
      fc.property(fc.nat(12), fc.nat(200), (matured, already) => {
        const r = completeLesson(
          input({ wordsNewlyMatured: matured, day: { ...input().day, gpAwarded: already } }),
        );
        expect(allocateGp(r.gp)).toEqual(r.gpRows);
      }),
    );
  });
});

describe('completeLesson — streak milestone pearls (GQ17)', () => {
  it('pays the 7-day milestone the first time the streak ever reaches 7', () => {
    const r = completeLesson(
      input({ streak: { ...input().streak, currentLength: 6, longestLength: 6 } }),
    );
    expect(r.streak.currentLength).toBe(7);
    expect(r.pearls).toContainEqual({ reason: 'streak_milestone', amount: 25 });
  });

  it('does not pay it again after a break and a regrow', () => {
    const r = completeLesson(
      input({ streak: { ...input().streak, currentLength: 6, longestLength: 40 } }),
    );
    expect(r.streak.currentLength).toBe(7);
    expect(r.pearls.some((p) => p.reason === 'streak_milestone')).toBe(false);
  });
});
