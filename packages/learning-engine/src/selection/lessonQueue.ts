import { C } from '../constants.js';
import { breakTypeRuns, MAX_SAME_TYPE_RUN, type Interleavable } from './interleave.js';

/**
 * How many due cards a lesson asks to mix in — GQ18.
 *
 * `newItemRatio` is the share of the queue that is new (`lessons.new_item_ratio`,
 * `02 §5.1`). The lesson contributes L items and they are never dropped, so the
 * review count that makes new items the fraction `r` is `round(L × (1 − r) / r)`.
 * `r >= 1` asks for none. The result is clamped so `L + reviews <= maxItems`
 * (`07 §14`). When L is already at the cap, reviews are 0 rather than the lesson
 * being shortened.
 *
 * `r <= 0` makes that formula divide by zero. The limit as r → 0+ fills every
 * remaining slot, which is what "no new-item share" means once lesson items stay.
 * `07 §15` GQ18 (delegated to Claude, 2026-11-18): `r = 0` is a review-only lesson.
 */
export function reviewSlotCount(
  lessonCount: number,
  newItemRatio: number,
  maxItems: number = C.selection.maxItems,
): number {
  if (lessonCount <= 0) return 0;
  const room = Math.max(0, maxItems - lessonCount);
  if (newItemRatio >= 1) return 0;
  if (!(newItemRatio > 0)) return room;
  const raw = Math.round((lessonCount * (1 - newItemRatio)) / newItemRatio);
  if (raw <= 0) return 0;
  return Math.min(raw, room);
}

/**
 * Places due-review items into a lesson's authored order.
 *
 * Reviews are spread evenly through the gaps *between* lesson items, so they are
 * never first or last when the lesson has two or more items, and lesson items keep
 * their relative order (`02 §5.1` is a teaching sequence). `breakTypeRuns` then
 * repairs type monotony (`07 §5.3`). It is free to move any item, so the original
 * first and last are pinned back and the lesson items are written back into the
 * lesson slots in their authored order. Where that still leaves a run of three and
 * some other interior placement would not, that placement is used instead.
 *
 * A lesson of fewer than two items has no interior gap. Reviews are appended after
 * the lesson item so nothing is dropped (I3) and the teaching item stays first.
 * `07 §15` GQ18: accepted — MVP lessons have 12–18 items (`02 §5.1`), so this is an
 * authoring edge case, and dropping a due card would be worse than ending on one.
 */
export function buildLessonQueue<T extends Interleavable>(
  lessonItems: readonly T[],
  reviewItems: readonly T[],
): T[] {
  if (lessonItems.length === 0) return [...reviewItems];
  if (reviewItems.length === 0) return [...lessonItems];

  const spread =
    lessonItems.length < 2
      ? [...lessonItems, ...reviewItems]
      : stitch(lessonItems, reviewItems, evenGapCounts(lessonItems.length - 1, reviewItems.length));

  let placed = spread;
  if (lessonItems.length >= 2 && maxTypeRun(spread) > MAX_SAME_TYPE_RUN) {
    placed = findPlacement(lessonItems, reviewItems) ?? spread;
  }

  const pinned = restoreLessonOrder(rePin(placed), lessonItems);
  // Re-pinning the ends can put a run back. The spread-or-search placement already
  // obeys the lesson order, so it wins when the repair made the run longer.
  return maxTypeRun(pinned) <= maxTypeRun(placed) ? pinned : [...placed];
}

/** How many reviews land in each gap between lesson items. Counts differ by at most one. */
function evenGapCounts(gaps: number, reviewCount: number): number[] {
  const counts = Array.from({ length: gaps }, () => Math.floor(reviewCount / gaps));
  const extra = reviewCount % gaps;
  for (let g = 0; g < gaps; g++) {
    const before = Math.floor((g * extra) / gaps);
    const after = Math.floor(((g + 1) * extra) / gaps);
    if (after > before) counts[g] = (counts[g] ?? 0) + 1;
  }
  return counts;
}

function stitch<T>(lessons: readonly T[], reviews: readonly T[], counts: readonly number[]): T[] {
  const out: T[] = [];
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

/**
 * Puts the spread's original first and last back at the ends after `breakTypeRuns`.
 * The repair may move either one; the lesson's opening and closing items are a
 * teaching choice, not a type-run casualty.
 */
function rePin<T extends Interleavable>(placed: readonly T[]): T[] {
  if (placed.length <= 2) return [...placed];
  const first = placed[0] as T;
  const last = placed[placed.length - 1] as T;
  const middle = breakTypeRuns(placed).filter((item) => item !== first && item !== last);
  return [first, ...middle, last];
}

/** Lesson slots keep the authored order. Review slots stay where the repair put them. */
function restoreLessonOrder<T extends Interleavable>(
  queue: readonly T[],
  lessons: readonly T[],
): T[] {
  const ids = new Set(lessons.map((lesson) => lesson.itemId));
  let i = 0;
  return queue.map((item) => {
    if (!ids.has(item.itemId)) return item;
    const next = lessons[i];
    i += 1;
    return next ?? item;
  });
}

function maxTypeRun(queue: readonly { readonly type: string }[]): number {
  let max = 0;
  let run = 0;
  let prev = '';
  for (const item of queue) {
    run = item.type === prev ? run + 1 : 1;
    prev = item.type;
    if (run > max) max = run;
  }
  return max;
}

/**
 * An interior placement that preserves the lesson order and the pinned ends, and has
 * no type run past the limit. Null when no such placement exists.
 *
 * Reviews may go in ANY order (GQ18): every due card in the queue is served in this
 * session either way, so their relative order carries no product meaning — and
 * holding it fixed made some queues needlessly monotonous (found by the property
 * test: lessons d,c,c with reviews a,c,c). Reviews are tried in their given order
 * first, so the overdue-first order survives whenever it already works.
 *
 * Memoised on (next middle lesson, used reviews as a bitmask, tail type, tail
 * length). A lesson holds at most `C.selection.maxItems` items, so the mask stays small.
 */
function findPlacement<T extends Interleavable>(
  lessons: readonly T[],
  reviews: readonly T[],
): T[] | null {
  const first = lessons[0];
  const last = lessons[lessons.length - 1];
  if (first === undefined || last === undefined) return null;
  const middle = lessons.slice(1, -1);
  const full = (1 << reviews.length) - 1;

  type Step = { readonly kind: 'L' } | { readonly kind: 'R'; readonly index: number };
  const key = (mi: number, mask: number, tail: string, len: number): string =>
    `${mi}|${mask}|${len}|${tail}`;
  const memo = new Map<string, boolean>();
  const choice = new Map<string, Step>();

  const can = (mi: number, mask: number, tail: string, len: number): boolean => {
    if (mi === middle.length && mask === full) {
      const nextLen = last.type === tail ? len + 1 : 1;
      return nextLen <= MAX_SAME_TYPE_RUN;
    }
    const k = key(mi, mask, tail, len);
    const cached = memo.get(k);
    if (cached !== undefined) return cached;

    const steps: Step[] = [];
    if (mi < middle.length) steps.push({ kind: 'L' });
    for (let r = 0; r < reviews.length; r++) {
      if ((mask & (1 << r)) === 0) steps.push({ kind: 'R', index: r });
    }
    for (const step of steps) {
      const item = step.kind === 'L' ? middle[mi] : reviews[step.index];
      if (item === undefined) continue;
      const nextLen = item.type === tail ? len + 1 : 1;
      if (nextLen > MAX_SAME_TYPE_RUN) continue;
      const nextMi = step.kind === 'L' ? mi + 1 : mi;
      const nextMask = step.kind === 'R' ? mask | (1 << step.index) : mask;
      if (can(nextMi, nextMask, item.type, nextLen)) {
        choice.set(k, step);
        memo.set(k, true);
        return true;
      }
    }
    memo.set(k, false);
    return false;
  };

  if (!can(0, 0, first.type, 1)) return null;

  const out: T[] = [first];
  let mi = 0;
  let mask = 0;
  let tail = first.type;
  let len = 1;
  while (mi < middle.length || mask !== full) {
    const step = choice.get(key(mi, mask, tail, len));
    if (step === undefined) return null;
    const item = step.kind === 'L' ? middle[mi] : reviews[step.index];
    if (item === undefined) return null;
    out.push(item);
    len = item.type === tail ? len + 1 : 1;
    tail = item.type;
    if (step.kind === 'L') mi += 1;
    else mask |= 1 << step.index;
  }
  out.push(last);
  return out;
}
