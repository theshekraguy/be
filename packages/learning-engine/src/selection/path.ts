/**
 * The Path's node states — `03 PA-1`, `24 §5` P60. The same order `create` and
 * `complete` use for "the next lesson": units by ordinal, lessons by ordinal.
 *
 * A lesson finished at least once is `complete` (and stays complete — I4: replaying it
 * never relocks it). The first unfinished lesson is `current`. Every other unfinished
 * lesson is `locked`. So there is at most one `current`, and none once all are done.
 */
export type PathNodeStatus = 'complete' | 'current' | 'locked';

export function pathStatuses(
  lessonsInOrder: readonly { readonly id: string; readonly completed: boolean }[],
): Map<string, PathNodeStatus> {
  const out = new Map<string, PathNodeStatus>();
  let currentTaken = false;
  for (const l of lessonsInOrder) {
    if (l.completed) out.set(l.id, 'complete');
    else if (!currentTaken) {
      out.set(l.id, 'current');
      currentTaken = true;
    } else out.set(l.id, 'locked');
  }
  return out;
}
