import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CHECKPOINT, GP_WEIGHTS } from '../../constants.js';
import {
  checkpointGpDue,
  checkpointOutcome,
  repairLessons,
  type CheckpointAnswer,
} from '../checkpoint.js';
import { completeLesson, type LessonCompletionInput } from '../completion.js';

const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `i${i + 1}`);

/** The GQ23 walk: first attempts in order, then each miss again until it is right. */
function walk(items: readonly string[], firstTry: readonly boolean[]): CheckpointAnswer[] {
  const out: CheckpointAnswer[] = items.map((itemId, i) => ({
    itemId,
    attemptNo: 1,
    correct: firstTry[i] === true,
  }));
  items.forEach((itemId, i) => {
    if (firstTry[i] !== true) out.push({ itemId, attemptNo: 2, correct: true });
  });
  return out;
}

describe('checkpointOutcome — 02 §8.2, GQ25', () => {
  it('passes at 70% right on the first attempt, and not at 66%', () => {
    const items = ids(15);
    const eleven = walk(
      items,
      items.map((_, i) => i < 11),
    );
    expect(checkpointOutcome(items, eleven)).toMatchObject({
      firstTryCorrect: 11,
      scorePercent: 73,
      passed: true,
    });
    const ten = walk(
      items,
      items.map((_, i) => i < 10),
    );
    expect(checkpointOutcome(items, ten)).toMatchObject({ scorePercent: 66, passed: false });
    expect(checkpointOutcome(items, ten).missedItemIds).toEqual(items.slice(10));
  });

  it('does not count a retry that came right later', () => {
    const items = ids(2);
    const o = checkpointOutcome(items, [
      { itemId: 'i1', attemptNo: 1, correct: false },
      { itemId: 'i2', attemptNo: 1, correct: true },
      { itemId: 'i1', attemptNo: 2, correct: true },
    ]);
    expect(o).toMatchObject({ firstTryCorrect: 1, scorePercent: 50, passed: false });
  });

  it('counts an item with no first attempt as missed, and an empty checkpoint as failed', () => {
    expect(
      checkpointOutcome(ids(2), [{ itemId: 'i1', attemptNo: 1, correct: true }]),
    ).toMatchObject({ firstTryCorrect: 1, missedItemIds: ['i2'] });
    expect(checkpointOutcome([], [])).toMatchObject({ passed: false, scorePercent: 0 });
  });

  it('is decided by first attempts alone, whatever the retries', () => {
    fc.assert(
      fc.property(
        fc.array(fc.boolean(), { minLength: 1, maxLength: 20 }),
        fc.array(fc.boolean(), { maxLength: 20 }),
        (firstTry, noise) => {
          const items = ids(firstTry.length);
          const base = checkpointOutcome(items, walk(items, firstTry));
          // Extra later attempts, right or wrong, change nothing.
          const extra = noise.map((correct, i) => ({
            itemId: items[i % items.length] as string,
            attemptNo: 3,
            correct,
          }));
          expect(checkpointOutcome(items, [...walk(items, firstTry), ...extra])).toEqual(base);
          expect(base.passed).toBe(base.firstTryCorrect / items.length >= CHECKPOINT.passRatio);
          expect(base.firstTryCorrect + base.missedItemIds.length).toBe(items.length);
        },
      ),
    );
  });
});

describe('repairLessons — GQ25', () => {
  const failed = checkpointOutcome(ids(4), walk(ids(4), [false, false, false, true]));

  it('offers the lessons teaching the most misses, in teaching order on a tie, at most 3', () => {
    const picked = repairLessons(failed, [
      { lessonId: 'L1', ordinal: 1, coversItemIds: ['i1'] },
      { lessonId: 'L2', ordinal: 2, coversItemIds: ['i1', 'i2', 'i3'] },
      { lessonId: 'L3', ordinal: 3, coversItemIds: ['i4'] },
      { lessonId: 'L4', ordinal: 4, coversItemIds: ['i2'] },
      { lessonId: 'L5', ordinal: 5, coversItemIds: ['i3', 'i3'] },
    ]);
    expect(picked).toEqual(['L2', 'L1', 'L4']);
  });

  it('offers nothing on a pass, and never a lesson that covers no miss', () => {
    const passed = checkpointOutcome(ids(1), walk(ids(1), [true]));
    expect(repairLessons(passed, [{ lessonId: 'L1', ordinal: 1, coversItemIds: ['i1'] }])).toEqual(
      [],
    );
    expect(repairLessons(failed, [{ lessonId: 'L9', ordinal: 1, coversItemIds: ['i4'] }])).toEqual(
      [],
    );
  });

  it('breaks a full tie by lesson id, so two runtimes pick the same set', () => {
    const tie = [
      { lessonId: 'Lb', ordinal: 1, coversItemIds: ['i1'] },
      { lessonId: 'La', ordinal: 1, coversItemIds: ['i2'] },
      { lessonId: 'Lc', ordinal: 1, coversItemIds: ['i3'] },
      { lessonId: 'La2', ordinal: 1, coversItemIds: ['i1'] },
    ];
    expect(repairLessons(failed, tie)).toEqual(['La', 'La2', 'Lb']);
    expect(repairLessons(failed, [...tie].reverse())).toEqual(['La', 'La2', 'Lb']);
  });
});

describe('checkpoint GP — GQ25, once per checkpoint', () => {
  const pass = checkpointOutcome(ids(1), walk(ids(1), [true]));
  const fail = checkpointOutcome(ids(1), walk(ids(1), [false]));

  it('is due on the first pass only', () => {
    expect(checkpointGpDue(pass, false)).toBe(true);
    expect(checkpointGpDue(pass, true)).toBe(false);
    expect(checkpointGpDue(fail, false)).toBe(false);
  });

  const input: LessonCompletionInput = {
    answers: [{ correct: true }],
    mode: 'normal',
    wordsNewlyMatured: 0,
    today: '2026-11-19',
    nowMs: Date.UTC(2026, 10, 19, 6),
    day: { xp: 0, lessons: 0, reviews: 0, gpAwarded: 0, goalXp: 50 },
    streak: {
      currentLength: 0,
      longestLength: 0,
      lastActiveDate: null,
      freezesHeld: 0,
      frozeYesterday: false,
      brokenAt: null,
      repairAvailableUntilMs: null,
      previousLengthForRepair: null,
      lastFreeRepairDate: null,
    },
    onVacation: false,
    treeGpBefore: 0,
    dueReviews: 0,
  };

  it('adds a checkpoint GP row to the lesson, under the daily cap', () => {
    const plain = completeLesson(input);
    const paid = completeLesson({ ...input, checkpointPassedFirstTime: true });
    expect(plain.gpRows.find((r) => r.source === 'checkpoint')).toBeUndefined();
    expect(paid.gpRows.find((r) => r.source === 'checkpoint')?.amount).toBe(GP_WEIGHTS.checkpoint);
    expect(paid.gp.awarded - plain.gp.awarded).toBe(GP_WEIGHTS.checkpoint);

    const nearCap = completeLesson({
      ...input,
      checkpointPassedFirstTime: true,
      day: { ...input.day, gpAwarded: 110 },
    });
    expect(nearCap.gp.awarded).toBe(0);
  });
});
