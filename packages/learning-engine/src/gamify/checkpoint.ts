import { CHECKPOINT } from '../constants.js';

/**
 * The unit checkpoint — `02 §8.2`, `07 §15` GQ25.
 *
 * Ring 1, pure. A checkpoint is a lesson of kind `checkpoint`: it is walked like any
 * lesson (GQ23 — a miss comes back at the end until it is right), and completing it
 * moves the path on whatever the score (`02 §8.2`: "never a hard block"). The score
 * decides two things only: the checkpoint GP, once per checkpoint ever, and whether
 * the results screen offers a repair set.
 */

/** One recorded answer in the checkpoint session. */
export interface CheckpointAnswer {
  readonly itemId: string;
  readonly attemptNo: number;
  readonly correct: boolean;
}

export interface CheckpointOutcome {
  /** Items in the checkpoint, i.e. the denominator. */
  readonly items: number;
  /** Items answered correctly on their first attempt. */
  readonly firstTryCorrect: number;
  /** 0..100, whole percent, rounded down so 69.9% never reads as 70. */
  readonly scorePercent: number;
  readonly passed: boolean;
  /** Items missed on the first attempt — what a repair set is built from. */
  readonly missedItemIds: readonly string[];
}

/**
 * Scores a checkpoint on FIRST attempts. A retry that comes right later is learning,
 * not evidence the learner already knew it, so it does not count toward the pass.
 * An item with no first attempt recorded counts as missed.
 */
export function checkpointOutcome(
  itemIds: readonly string[],
  answers: readonly CheckpointAnswer[],
): CheckpointOutcome {
  const first = new Map<string, boolean>();
  for (const a of answers) {
    if (a.attemptNo === 1 && !first.has(a.itemId)) first.set(a.itemId, a.correct);
  }
  const items = new Set(itemIds);
  let firstTryCorrect = 0;
  const missedItemIds: string[] = [];
  for (const id of items) {
    if (first.get(id) === true) firstTryCorrect += 1;
    else missedItemIds.push(id);
  }
  const ratio = items.size === 0 ? 0 : firstTryCorrect / items.size;
  return {
    items: items.size,
    firstTryCorrect,
    scorePercent: Math.floor(ratio * 100),
    passed: items.size > 0 && ratio >= CHECKPOINT.passRatio,
    missedItemIds,
  };
}

/** A candidate repair lesson: a lesson in the checkpoint's unit and what it teaches. */
export interface RepairCandidate {
  readonly lessonId: string;
  readonly ordinal: number;
  /** Ids of the checkpoint items whose word or skill this lesson teaches. */
  readonly coversItemIds: readonly string[];
}

/**
 * The repair set (GQ25): the lessons that teach the most missed items, at most
 * `CHECKPOINT.repairLessons`, ties broken by teaching order. A lesson covering no
 * missed item is never offered — a repair set must be about the misses. A pass, or a
 * miss nothing in the unit teaches, offers none.
 */
export function repairLessons(
  outcome: CheckpointOutcome,
  candidates: readonly RepairCandidate[],
): string[] {
  if (outcome.passed) return [];
  const missed = new Set(outcome.missedItemIds);
  return candidates
    .map((c) => ({ c, hits: new Set(c.coversItemIds.filter((id) => missed.has(id))).size }))
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.c.ordinal - b.c.ordinal || cmp(a.c.lessonId, b.c.lessonId))
    .slice(0, CHECKPOINT.repairLessons)
    .map((x) => x.c.lessonId);
}

/**
 * Whether this completion earns the checkpoint GP: a pass, on a checkpoint the learner
 * has never been paid for. "Paid before" comes from the GP ledger, not from a flag, so
 * a replayed completion can never pay twice.
 */
export function checkpointGpDue(outcome: CheckpointOutcome, paidBefore: boolean): boolean {
  return outcome.passed && !paidBefore;
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
