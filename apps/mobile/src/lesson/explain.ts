/**
 * Auto-open decision for the "বুঝিয়ে দাও" sheet (`02 §5.3`, T-029b).
 *
 * Pure: the hook opens once per returned key. A right answer with an id still
 * shows the button; only `autoOpenExplanation` produces a key.
 */
import type { SubmitAnswerResponse } from '@boro/schemas';

/**
 * The key the sheet should auto-open for, or null when it must stay closed
 * until the learner taps ℹ️.
 *
 * Null when there is no response, auto-open is off, the id is missing, or
 * there is no attempt identity yet. Same inputs always yield the same key so
 * the hook's ref can refuse a second open for the same answer.
 */
export function autoOpenKey(
  graded: SubmitAnswerResponse | undefined,
  attemptIdentity: string | null,
): string | null {
  if (graded === undefined) return null;
  if (!graded.autoOpenExplanation) return null;
  if (graded.explanationId === null) return null;
  if (attemptIdentity === null) return null;
  return `${graded.explanationId}:${attemptIdentity}`;
}
