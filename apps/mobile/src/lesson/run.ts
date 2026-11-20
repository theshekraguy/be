/**
 * The progress bar's টানা (run) count (`04 §6.9`): consecutive FIRST-TRY correct
 * answers in this session. Display only — it awards nothing; a miss or a
 * re-asked item simply ends it (I4: nothing earned goes down, and the run was
 * never an earning).
 */
export function nextRun(run: number, correct: boolean, attemptNo: number): number {
  if (!correct || attemptNo !== 1) return 0;
  const current = Number.isFinite(run) && run > 0 ? Math.trunc(run) : 0;
  return current + 1;
}

/** What the bar shows right now: the graded answer counts before "continue" commits it. */
export function shownRun(
  run: number,
  graded: { readonly correct: boolean } | undefined,
  attemptNo: number,
): number {
  if (graded === undefined) return run;
  return nextRun(run, graded.correct, attemptNo);
}
