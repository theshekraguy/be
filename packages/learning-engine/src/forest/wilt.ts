import { addDays, daysBetween, type LocalDate } from '../timing/localDay.js';
import { C } from '../constants.js';

/**
 * Wilt — `07 §13.3`, and the clearest expression of invariant I4 in the product.
 *
 * **GP, stage, word count and the journal are never reduced.** Only `vigour` — a
 * purely visual property — responds to absence, and it is floored at 40, so the tree
 * never dies.
 *
 * This is not sentiment. `PLAN.md §2` I4: "Loss-aversion mechanics drive uninstalls
 * in low-income markets." A learner who comes back after a fortnight must find their
 * forest intact and looking a bit sorry for itself, not gone.
 *
 * `11 §8.2` makes "wilt never touches GP, stage or journal" a required property test.
 */
export const VIGOUR_FLOOR = C.forest.vigourFloor;
export const VIGOUR_FULL = 100;

export function wiltVigour(daysInactive: number, onVacation: boolean, frozen: boolean): number {
  // Vacation mode and a streak freeze both suspend wilt entirely (`07 §9.3`).
  if (onVacation || frozen) return VIGOUR_FULL;
  if (daysInactive <= 0) return VIGOUR_FULL;
  if (daysInactive === 1) return 95;
  if (daysInactive <= 3) return 80;
  if (daysInactive <= 7) return 60;
  if (daysInactive <= 14) return 45;
  return VIGOUR_FLOOR;
}

/** Recovery is +10 percentage points per active day (`07 §13.3`). */
export function recoverVigour(current: number): number {
  return Math.min(VIGOUR_FULL, Math.max(VIGOUR_FLOOR, current) + C.forest.recoverPerDay);
}

/** Days of activity needed to get back to full from here. */
export function daysToFullVigour(current: number): number {
  return Math.max(
    0,
    Math.ceil((VIGOUR_FULL - Math.max(VIGOUR_FLOOR, current)) / C.forest.recoverPerDay),
  );
}

/**
 * One learner's days, as the wilt job reads them (`07 §13.3`, `24 §5` P92).
 *
 * Days are the learner's own local dates. A day before `today` is complete: it was
 * either active, suspended, or missed. `today` is still running, so it counts only
 * once it is active — an unfinished day is never a missed one.
 */
export interface VigourHistory {
  readonly today: LocalDate;
  /** The first day replayed. Everything earlier is summed up by `lastActiveBefore`. */
  readonly from: LocalDate;
  /** The last active day before `from`, or null when there was none. */
  readonly lastActiveBefore: LocalDate | null;
  /** Days with a lesson or a review — a streak-extending day. */
  readonly activeDays: ReadonlySet<LocalDate>;
  /** Missed days that do not wilt: one covered by a streak freeze, or a vacation day. */
  readonly suspendedDays: ReadonlySet<LocalDate>;
}

/**
 * A learner's vigour today, replayed from their days. `07 §13.3` gives the two rules
 * and this is how they combine: a missed day can only lower vigour, to the level for
 * the run of missed days so far (`wiltVigour`); an active day raises it by
 * `recoverPerDay` (`recoverVigour`). So a one-day gap is back to full on return, a
 * fortnight away takes six active days, and a recovering tree that misses a day keeps
 * what it had rather than jumping back to 95.
 *
 * Pure, so the job is idempotent: a re-run over the same days writes the same value.
 * It never reads or returns GP, stage, word count or the journal (I4).
 */
export function vigourFromHistory(h: VigourHistory): number {
  let missed =
    h.lastActiveBefore === null ? 0 : Math.max(0, daysBetween(h.lastActiveBefore, h.from) - 1);
  let vigour = wiltVigour(missed, false, false);
  let everActive = h.lastActiveBefore !== null;
  for (let day = h.from; daysBetween(day, h.today) >= 0; day = addDays(day, 1)) {
    if (h.activeDays.has(day)) {
      vigour = recoverVigour(vigour);
      missed = 0;
      everActive = true;
    } else if (day !== h.today && everActive && !h.suspendedDays.has(day)) {
      missed += 1;
      vigour = Math.min(vigour, wiltVigour(missed, false, false));
    }
  }
  return vigour;
}
