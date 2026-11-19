/**
 * How the achievements screen orders the server's list.
 *
 * Unlocked first, newest first. Locked rows keep the server's display order
 * (`listAchievements` orders by ordinal). Dates go out through `learnerDate`,
 * so a Bangla locale gets Bangla digits (P48).
 */
import { learnerCopy, learnerDate } from '../copy';

export interface UnlockStamp {
  readonly unlockedAt: string | null;
}

/** Unparseable stamps sort as oldest, so they cannot jump ahead of a real date. */
function unlockTime(iso: string | null): number {
  if (iso === null) return Number.NEGATIVE_INFINITY;
  const time = Date.parse(iso);
  return Number.isFinite(time) ? time : Number.NEGATIVE_INFINITY;
}

export function displayOrder<T extends UnlockStamp>(rows: readonly T[]): T[] {
  const unlocked: T[] = [];
  const locked: T[] = [];
  for (const row of rows) {
    if (row.unlockedAt === null) locked.push(row);
    else unlocked.push(row);
  }
  const newest = [...unlocked].sort((a, b) => unlockTime(b.unlockedAt) - unlockTime(a.unlockedAt));
  return [...newest, ...locked];
}

/** The date the learner unlocked it, or the locked label. */
export function achievementStatusText(unlockedAt: string | null): string {
  if (unlockedAt === null) return learnerCopy('achievement.locked');
  return learnerDate(unlockedAt);
}
