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
