/**
 * The "next review" line on a graded answer. Display only: the card's due
 * instant stays the server's. The line says how coarse the wait is.
 *
 * Under an hour → minutes. Under a day → hours. Otherwise days. The count
 * rounds up and is at least 1. Numerals follow the translator (AQ26, P48).
 *
 * TODO(spec): a due instant that has already passed, and a string that is not
 * a time, are not in the brief. A past due shows the one-minute minimum. An
 * unparseable value returns null so the screen omits the line.
 */
import type { Translator } from '@boro/i18n';
import { learnerCopy } from '../copy';

/** One minute. A display bucket, not an SRS interval. */
export const DUE_MINUTE_MS = 60_000;

/** The line stays in minutes strictly below this. */
export const DUE_HOUR_MS = 60 * DUE_MINUTE_MS;

/** The line stays in hours strictly below this. */
export const DUE_DAY_MS = 24 * DUE_HOUR_MS;

function units(waitMs: number, sizeMs: number): number {
  const count = Math.ceil(waitMs / sizeMs);
  if (!Number.isFinite(count) || count < 1) return 1;
  return count;
}

export function nextReviewLabel(dueIso: string, nowMs: number, copy: Translator): string | null {
  const dueMs = Date.parse(dueIso);
  if (!Number.isFinite(dueMs) || !Number.isFinite(nowMs)) return null;
  const remaining = dueMs - nowMs;
  const wait = remaining > 0 ? remaining : 0;
  if (wait < DUE_HOUR_MS) {
    return learnerCopy(copy, 'review.dueMinutes', { n: units(wait, DUE_MINUTE_MS) });
  }
  if (wait < DUE_DAY_MS) {
    return learnerCopy(copy, 'review.dueHours', { n: units(wait, DUE_HOUR_MS) });
  }
  const days = units(wait, DUE_DAY_MS);
  return learnerCopy(copy, days === 1 ? 'review.dueDay' : 'review.dueDays', { n: days });
}
