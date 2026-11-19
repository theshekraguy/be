import { MISTAKE_LEDGER } from '../constants.js';
import { daysBetween, type LocalDate } from '../timing/localDay.js';

/** A ledger row as the rule needs it (`06 §7.3`). */
export interface MistakeState {
  readonly consecutiveCorrects: number;
  /** The local day of the last counted event — the miss, or the last counted correct. */
  readonly lastEventOn: LocalDate | null;
  readonly resolved: boolean;
}

export type MistakeStep =
  /** Nothing to write. */
  | { readonly kind: 'none' }
  /** A miss: open (or reopen) the row and restart the count. */
  | { readonly kind: 'record' }
  /** A correct that counts toward leaving the ledger. */
  | { readonly kind: 'credit'; readonly consecutiveCorrects: number; readonly resolve: boolean };

/**
 * `03 RV-2` — what one graded answer does to the learner's ledger row for that item
 * (P58). Every miss is collected and restarts the count. A correct counts only on a
 * later local day than the last counted event, so the in-lesson re-ask of a miss
 * (GQ23) and a second correct the same day do not; the second counted correct
 * resolves the row. Nothing earned is touched: this is the ledger, not a reward (I4).
 */
export function mistakeStep(
  prev: MistakeState | null,
  correct: boolean,
  today: LocalDate,
): MistakeStep {
  if (!correct) return { kind: 'record' };
  if (prev === null || prev.resolved) return { kind: 'none' };
  if (
    prev.lastEventOn !== null &&
    daysBetween(prev.lastEventOn, today) < MISTAKE_LEDGER.minDaysBetween
  ) {
    return { kind: 'none' };
  }
  const consecutiveCorrects = prev.consecutiveCorrects + 1;
  return {
    kind: 'credit',
    consecutiveCorrects,
    resolve: consecutiveCorrects >= MISTAKE_LEDGER.resolveAfterCorrects,
  };
}
