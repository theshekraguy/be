import { C } from '../constants.js';

/**
 * Interleaving rules — `07 §5.3`. Each rule has a stated reason; none is aesthetic.
 */

export interface Interleavable {
  readonly itemId: string;
  readonly type: string;
  readonly skillId: string | null;
  readonly isAudio: boolean;
  readonly isProduction: boolean;
  readonly isSpeaking: boolean;
  readonly source: 'new' | 'srs_due' | 'mistake_ledger' | 'phoneme_drill' | 'warmup' | 'challenge';
}

export interface InterleaveViolation {
  readonly rule: string;
  readonly at: number;
  readonly detail: string;
}

/** `07 §14` selection.maxSameTypeRun = 2, i.e. never three consecutive. */
export const MAX_SAME_TYPE_RUN = C.selection.maxSameTypeRun;
export const AUDIO_EVERY = 6;
export const PRODUCTION_EVERY = 5;

/**
 * Checks a queue against `07 §5.3`. Returns violations rather than throwing, so the
 * caller can repair the order; a hard failure here would block a lesson over a
 * cosmetic ordering issue.
 */
export function checkInterleaving(queue: readonly Interleavable[]): InterleaveViolation[] {
  const violations: InterleaveViolation[] = [];

  // Type monotony is the #1 abandonment cause mid-lesson.
  let run = 1;
  for (let i = 1; i < queue.length; i++) {
    if (queue[i]?.type === queue[i - 1]?.type) {
      run++;
      if (run > MAX_SAME_TYPE_RUN) {
        violations.push({
          rule: 'maxSameTypeRun',
          at: i,
          detail: `${run} consecutive ${queue[i]?.type}`,
        });
      }
    } else run = 1;
  }

  // Blocked practice inflates in-session accuracy and depresses retention.
  for (let i = 1; i < queue.length; i++) {
    const a = queue[i - 1];
    const b = queue[i];
    if (a === undefined || b === undefined) continue;
    if (
      a.source === 'srs_due' &&
      b.source === 'srs_due' &&
      a.skillId !== null &&
      a.skillId === b.skillId
    ) {
      violations.push({
        rule: 'noConsecutiveSameSkillReview',
        at: i,
        detail: `skill ${a.skillId}`,
      });
    }
  }

  // Listening must not be optional.
  for (let start = 0; start + AUDIO_EVERY <= queue.length; start += AUDIO_EVERY) {
    const window = queue.slice(start, start + AUDIO_EVERY);
    if (!window.some((q) => q.isAudio)) {
      violations.push({ rule: 'audioEverySix', at: start, detail: 'no audio item in window' });
    }
  }

  // Recognition-only is the standing Duolingo criticism.
  for (let start = 0; start + PRODUCTION_EVERY <= queue.length; start += PRODUCTION_EVERY) {
    const window = queue.slice(start, start + PRODUCTION_EVERY);
    if (!window.some((q) => q.isProduction)) {
      violations.push({
        rule: 'productionEveryFive',
        at: start,
        detail: 'no production item in window',
      });
    }
  }

  // Mic permission friction at the start; fatigue at the end.
  if (queue[0]?.isSpeaking === true) {
    violations.push({ rule: 'speakingNotFirst', at: 0, detail: 'speaking item first' });
  }
  const last = queue.length - 1;
  if (last > 0 && queue[last]?.isSpeaking === true) {
    violations.push({ rule: 'speakingNotLast', at: last, detail: 'speaking item last' });
  }

  return violations;
}

/**
 * Reorders to satisfy `maxSameTypeRun`.
 *
 * Greedy, taking the EARLIEST remaining item whose type does not extend a run past
 * the limit. That keeps the result as close to the input as possible, which matters:
 * `02 §5.1`'s item ordering is a teaching sequence (recognition → pattern →
 * production → consolidation → challenge), not a shuffle, so this should disturb it
 * only where a rule forces it to.
 *
 * A first attempt swapped in place in a single pass. A property test found the flaw
 * immediately: a swap can create a new run at the destination, and one pass cannot
 * see runs it has already walked past. Greedy selection cannot have that problem,
 * because it only ever appends to a prefix it has already validated.
 *
 * Where a queue is all one type there is nothing to interleave with, so it comes back
 * unchanged and `checkInterleaving` still reports the violation — a silent reorder
 * that cannot fix the problem is worse than a visible report.
 */
export function breakTypeRuns<T extends Interleavable>(queue: readonly T[]): T[] {
  const remaining = queue.map((item, index) => ({ item, index }));
  const out: T[] = [];

  const remainingCount = (type: string): number =>
    remaining.reduce((n, r) => (r.item.type === type ? n + 1 : n), 0);

  const tailRun = (type: string): number => {
    let n = 0;
    for (let i = out.length - 1; i >= 0 && out[i]?.type === type; i--) n++;
    return n;
  };

  while (remaining.length > 0) {
    // Among the items that would NOT extend a run past the limit, take the one whose
    // type has the most left to place. Taking the earliest instead is not enough: a
    // property test found a queue of 6 + 5 + 1 where earliest-fit strands the five at
    // the end in an unbreakable run, because it spends the scarce separators too soon.
    let best = -1;
    let bestCount = -1;
    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      if (candidate === undefined) continue;
      if (tailRun(candidate.item.type) >= MAX_SAME_TYPE_RUN) continue;
      const count = remainingCount(candidate.item.type);
      // Strictly greater keeps it stable: among equal counts the earliest wins, which
      // preserves `02 §5.1`'s teaching sequence as far as the rules allow.
      if (count > bestCount) {
        bestCount = count;
        best = i;
      }
    }

    // Nothing fits: every remaining item would extend the run. Unavoidable — a queue
    // of one single type has nothing to interleave with — so take the next in order
    // and let `checkInterleaving` report it rather than loop forever.
    if (best === -1) best = 0;

    out.push(remaining[best]?.item as T);
    remaining.splice(best, 1);
  }

  return out;
}

/**
 * Whether a run limit is achievable for these type counts at all.
 *
 * With a limit of k, the most frequent type needs `ceil(count/k) - 1` separators
 * drawn from the others. A queue that fails this cannot be repaired by any
 * reordering, and `breakTypeRuns` returns it unchanged rather than pretending.
 */
export function runLimitFeasible(types: readonly string[], limit = MAX_SAME_TYPE_RUN): boolean {
  if (types.length === 0) return true;
  const counts = new Map<string, number>();
  for (const t of types) counts.set(t, (counts.get(t) ?? 0) + 1);
  const max = Math.max(...counts.values());
  const others = types.length - max;
  return Math.ceil(max / limit) - 1 <= others;
}
