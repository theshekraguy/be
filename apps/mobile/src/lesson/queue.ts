/**
 * The lesson queue. Items stay in the order `create` returned.
 *
 * A correct answer leaves the queue. A wrong one goes to the end with
 * `attemptNo + 1`, so the lesson cannot end until every item has been answered
 * correctly once — `complete` refuses anything less (P37). Nothing is dropped.
 */

export interface QueueEntry<T> {
  readonly item: T;
  readonly attemptNo: number;
}

export interface LessonQueue<T> {
  readonly pending: readonly QueueEntry<T>[];
  readonly solved: number;
  readonly total: number;
}

/** `attemptNo` starts at 1: that is the minimum the answer contract accepts. */
export function startQueue<T>(items: readonly T[]): LessonQueue<T> {
  return {
    pending: items.map((item) => ({ item, attemptNo: 1 })),
    solved: 0,
    total: items.length,
  };
}

export function currentEntry<T>(queue: LessonQueue<T>): QueueEntry<T> | undefined {
  return queue.pending[0];
}

export function isQueueFinished<T>(queue: LessonQueue<T>): boolean {
  return queue.pending.length === 0;
}

/**
 * Correct removes the head. Wrong appends it with the next attempt number.
 * An empty queue is returned unchanged. The head is the only entry touched,
 * and the previous `pending` array is not mutated.
 */
export function applyOutcome<T>(queue: LessonQueue<T>, correct: boolean): LessonQueue<T> {
  const head = queue.pending[0];
  if (head === undefined) return queue;
  if (correct) {
    return {
      pending: queue.pending.slice(1),
      solved: queue.solved + 1,
      total: queue.total,
    };
  }
  const again: QueueEntry<T> = { item: head.item, attemptNo: head.attemptNo + 1 };
  return {
    pending: [...queue.pending.slice(1), again],
    solved: queue.solved,
    total: queue.total,
  };
}

/**
 * Answered-correctly / total, as a 0–1 fraction for `ExerciseShell`.
 * `pendingCorrect` counts a miss-free grade that is still on screen, before
 * the learner has tapped continue and the queue has dropped the item.
 */
export function displayedProgress(solved: number, total: number, pendingCorrect: boolean): number {
  if (total <= 0) return 0;
  const credited = solved + (pendingCorrect ? 1 : 0);
  const fraction = credited / total;
  return fraction > 1 ? 1 : fraction;
}
