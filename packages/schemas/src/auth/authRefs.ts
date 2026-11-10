/** Re-exported so `auth.ts` does not reach across rings for primitives. */
export { Band, IsoDateTime, Locale, Uuid } from '../common/primitives.js';
export { DailyGoal as DailyGoalRef } from '../gamify/progress.js';
