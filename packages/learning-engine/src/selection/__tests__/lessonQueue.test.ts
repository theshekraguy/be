import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { C } from '../../constants.js';
import { breakTypeRuns, MAX_SAME_TYPE_RUN, type Interleavable } from '../interleave.js';
import { buildLessonQueue, reviewSlotCount } from '../lessonQueue.js';

function item(
  itemId: string,
  type: string,
  source: Interleavable['source'] = 'new',
): Interleavable {
  return {
    itemId,
    type,
    skillId: null,
    isAudio: false,
    isProduction: false,
    isSpeaking: false,
    source,
  };
}

function maxRun(queue: readonly { readonly type: string }[]): number {
  let max = 0;
  let run = 0;
  let prev = '';
  for (const entry of queue) {
    run = entry.type === prev ? run + 1 : 1;
    prev = entry.type;
    if (run > max) max = run;
  }
  return max;
}

function lessonIds(queue: readonly Interleavable[]): string[] {
  return queue.filter((entry) => entry.source === 'new').map((entry) => entry.itemId);
}

/** Every way to drop `reviews` ordered reviews into `gaps` buckets, order preserved. */
function distributions(gaps: number, reviews: number): number[][] {
  const out: number[][] = [];
  const current = Array.from({ length: gaps }, () => 0);
  const walk = (gap: number, remaining: number): void => {
    const last = gap === gaps - 1;
    if (last) {
      const slot = current[gap];
      if (slot === undefined) return;
      current[gap] = remaining;
      out.push([...current]);
      current[gap] = slot;
      return;
    }
    for (let n = 0; n <= remaining; n++) {
      current[gap] = n;
      walk(gap + 1, remaining - n);
    }
  };
  if (gaps > 0) walk(0, reviews);
  return out;
}

function permutations<T>(values: readonly T[]): T[][] {
  if (values.length <= 1) return [Array.from(values)];
  const out: T[][] = [];
  for (let i = 0; i < values.length; i++) {
    const head = values[i];
    if (head === undefined) continue;
    const rest = values.filter((_, j) => j !== i);
    for (const tail of permutations(rest)) out.push([head, ...tail]);
  }
  return out;
}

function stitch(
  lessons: readonly Interleavable[],
  reviews: readonly Interleavable[],
  counts: readonly number[],
): Interleavable[] {
  const out: Interleavable[] = [];
  let r = 0;
  for (let i = 0; i < lessons.length; i++) {
    const lesson = lessons[i];
    if (lesson !== undefined) out.push(lesson);
    if (i >= lessons.length - 1) continue;
    const n = counts[i] ?? 0;
    for (let k = 0; k < n; k++) {
      const review = reviews[r];
      if (review !== undefined) out.push(review);
      r += 1;
    }
  }
  return out;
}

/** Whether some interior placement avoids a run of three. Reviews may be reordered. */
function runAvoidable(
  lessons: readonly Interleavable[],
  reviews: readonly Interleavable[],
): boolean {
  if (lessons.length < 2) return reviews.length === 0 && maxRun(lessons) <= MAX_SAME_TYPE_RUN;
  for (const perm of permutations(reviews)) {
    for (const counts of distributions(lessons.length - 1, perm.length)) {
      if (maxRun(stitch(lessons, perm, counts)) <= MAX_SAME_TYPE_RUN) return true;
    }
  }
  return false;
}

describe('reviewSlotCount — GQ18', () => {
  it('asks for the reviews that make new items the lesson ratio', () => {
    // L = 12, r = 0.7 → round(12 × 0.3 / 0.7) = round(5.142) = 5, and 12 + 5 <= 18.
    expect(reviewSlotCount(12, 0.7)).toBe(5);
    // L = 2, the T-008 fixture. round(2 × 0.3 / 0.7) = round(0.857) = 1.
    expect(reviewSlotCount(2, 0.7)).toBe(1);
  });

  it('asks for none when the lesson is entirely new items', () => {
    expect(reviewSlotCount(10, 1)).toBe(0);
    expect(reviewSlotCount(10, 1.2)).toBe(0);
  });

  it('clamps so lesson items plus reviews stay within the cap', () => {
    // round(17 × 0.3 / 0.7) = 7, but 17 + 7 exceeds 18, and the 17 are never dropped.
    expect(reviewSlotCount(17, 0.7)).toBe(1);
    expect(reviewSlotCount(18, 0.7)).toBe(0);
    expect(reviewSlotCount(15, 0.7, C.selection.maxItems)).toBe(3);
  });

  it('fills the remaining room when the ratio is 0', () => {
    // TODO(spec): r = 0 divides the formula by zero. The limit fills the room.
    expect(reviewSlotCount(10, 0)).toBe(8);
    expect(reviewSlotCount(20, 0)).toBe(0);
  });

  it('is 0 for an empty lesson', () => {
    expect(reviewSlotCount(0, 0.7)).toBe(0);
    expect(reviewSlotCount(-3, 0.5)).toBe(0);
  });

  it('never asks for more reviews than the cap leaves room for', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 40 }),
        fc.integer({ min: 0, max: 100 }).map((n) => n / 100),
        (lessonCount, ratio) => {
          const n = reviewSlotCount(lessonCount, ratio, 18);
          expect(n).toBeGreaterThanOrEqual(0);
          if (lessonCount <= 0 || ratio >= 1) expect(n).toBe(0);
          else expect(n).toBeLessThanOrEqual(Math.max(0, 18 - lessonCount));
        },
      ),
    );
  });
});

describe('buildLessonQueue', () => {
  it('keeps lesson items in order and puts the one review between them', () => {
    const lessons = [item('L1', 'mcq'), item('L2', 'type')];
    const reviews = [item('R1', 'mcq', 'srs_due')];
    const out = buildLessonQueue(lessons, reviews);
    expect(out.map((entry) => entry.itemId)).toEqual(['L1', 'R1', 'L2']);
    expect(out[0]).toBe(lessons[0]);
    expect(out[out.length - 1]).toBe(lessons[1]);
  });

  it('spreads several reviews across the interior gaps', () => {
    const lessons = [item('L1', 'a'), item('L2', 'b'), item('L3', 'c'), item('L4', 'd')];
    const reviews = [item('R1', 'a', 'srs_due'), item('R2', 'b', 'srs_due')];
    const out = buildLessonQueue(lessons, reviews);
    expect(lessonIds(out)).toEqual(['L1', 'L2', 'L3', 'L4']);
    expect(out[0]?.itemId).toBe('L1');
    expect(out[out.length - 1]?.itemId).toBe('L4');
    expect(out).toHaveLength(6);
  });

  it('breaks a run the even spread would leave, without moving the ends', () => {
    // Four lesson items of one type and one review of another. The even spread
    // parks the review in the last gap, which leaves three of the type in a row.
    const lessons = [item('L1', 'a'), item('L2', 'a'), item('L3', 'a'), item('L4', 'a')];
    const reviews = [item('R', 'b', 'srs_due')];
    const out = buildLessonQueue(lessons, reviews);
    expect(maxRun(out)).toBeLessThanOrEqual(MAX_SAME_TYPE_RUN);
    expect(lessonIds(out)).toEqual(['L1', 'L2', 'L3', 'L4']);
    expect(out[0]?.itemId).toBe('L1');
    expect(out[out.length - 1]?.itemId).toBe('L4');
  });

  it('pins the first and last lesson items where breakTypeRuns would move them', () => {
    // The scarce type is first. breakTypeRuns starts with the majority type.
    const lessons = [item('L1', 'audio'), item('L2', 'mcq'), item('L3', 'z'), item('L4', 'mcq')];
    const reviews = [item('R', 'z', 'srs_due')];
    const out = buildLessonQueue(lessons, reviews);
    const spread = [lessons[0], lessons[1], lessons[2], reviews[0], lessons[3]] as Interleavable[];
    expect(breakTypeRuns(spread)[0]).not.toBe(lessons[0]);
    expect(out[0]).toBe(lessons[0]);
    expect(out[out.length - 1]).toBe(lessons[3]);
    expect(lessonIds(out)).toEqual(['L1', 'L2', 'L3', 'L4']);
  });

  it('returns a single-type queue unchanged rather than dropping items', () => {
    const lessons = [item('L1', 'a'), item('L2', 'a'), item('L3', 'a')];
    const reviews = [item('R1', 'a', 'srs_due'), item('R2', 'a', 'srs_due')];
    const out = buildLessonQueue(lessons, reviews);
    expect(out).toHaveLength(5);
    expect(lessonIds(out)).toEqual(['L1', 'L2', 'L3']);
    expect(out[0]?.itemId).toBe('L1');
    expect(out[out.length - 1]?.itemId).toBe('L3');
    expect(maxRun(out)).toBeGreaterThan(MAX_SAME_TYPE_RUN);
  });

  it('appends reviews after a one-item lesson', () => {
    // TODO(spec): no interior gap, so the review is last.
    const lessons = [item('L1', 'a')];
    const reviews = [item('R1', 'b', 'srs_due')];
    expect(buildLessonQueue(lessons, reviews).map((entry) => entry.itemId)).toEqual(['L1', 'R1']);
  });

  it('returns reviews alone when the lesson is empty, and lessons alone when nothing is due', () => {
    const reviews = [item('R1', 'a', 'srs_due')];
    expect(buildLessonQueue([], reviews)).toEqual(reviews);
    const lessons = [item('L1', 'a'), item('L2', 'b')];
    expect(buildLessonQueue(lessons, [])).toEqual(lessons);
  });

  it('reorders reviews when that is what avoids a run (regression: CI seed 2142738456)', () => {
    // Lessons d,c,c and reviews a,c,c: with reviews held in order every placement ends
    // c,c,c; putting a review c before the a breaks the run (GQ18).
    const lessons = [item('L0', 'd'), item('L1', 'c'), item('L2', 'c')];
    const reviews = [
      item('R0', 'a', 'srs_due'),
      item('R1', 'c', 'srs_due'),
      item('R2', 'c', 'srs_due'),
    ];
    const out = buildLessonQueue(lessons, reviews);
    expect(maxRun(out)).toBeLessThanOrEqual(MAX_SAME_TYPE_RUN);
    expect(lessonIds(out)).toEqual(['L0', 'L1', 'L2']);
    expect(out[0]?.itemId).toBe('L0');
    expect(out[out.length - 1]?.itemId).toBe('L2');
  });

  it('keeps every item, the lesson order, and a feasible type run', () => {
    const types = ['a', 'b', 'c', 'd'] as const;
    const arb = fc
      .array(fc.constantFrom(...types), { minLength: 2, maxLength: 6 })
      .chain((lessonTypes) =>
        fc.array(fc.constantFrom(...types), { minLength: 0, maxLength: 4 }).map((reviewTypes) => ({
          lessons: lessonTypes.map((type, i) => item(`L${i}`, type)),
          reviews: reviewTypes.map((type, i) => item(`R${i}`, type, 'srs_due')),
        })),
      );

    fc.assert(
      fc.property(arb, ({ lessons, reviews }) => {
        const out = buildLessonQueue(lessons, reviews);
        expect(out).toHaveLength(lessons.length + reviews.length);
        expect(new Set(out.map((entry) => entry.itemId)).size).toBe(out.length);
        expect(lessonIds(out)).toEqual(lessons.map((entry) => entry.itemId));
        expect(out[0]?.itemId).toBe(lessons[0]?.itemId);
        expect(out[out.length - 1]?.itemId).toBe(lessons[lessons.length - 1]?.itemId);
        if (lessons.length <= 5 && reviews.length <= 3 && runAvoidable(lessons, reviews)) {
          expect(maxRun(out)).toBeLessThanOrEqual(MAX_SAME_TYPE_RUN);
        }
      }),
    );
  });
});
