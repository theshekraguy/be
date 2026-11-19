/**
 * The learner's day, for the home screen — ring 3. `GET /v1/me/progress` (T-036, P55).
 * Reads only; every number is a ledger rollup the reward paths maintain.
 */
import { and, count, eq, lte, ne } from 'drizzle-orm';
import type { Database } from '../client.js';
import { streaks, userXpDaily, userXpTotals, wallets } from '../schema/gamification.js';
import { userProfiles } from '../schema/identity.js';
import { srsCards } from '../schema/learning.js';
import { findNextLesson } from './completion.js';

const iso = (v: string | null): string | null => (v === null ? null : new Date(v).toISOString());

export async function loadProgress(
  db: Database,
  args: { readonly userId: string; readonly localDate: string; readonly nowIso: string },
) {
  const { userId, localDate } = args;
  const [day] = await db
    .select()
    .from(userXpDaily)
    .where(and(eq(userXpDaily.userId, userId), eq(userXpDaily.localDate, localDate)));
  const [profile] = await db
    .select({
      goalXp: userProfiles.dailyGoalXp,
      band: userProfiles.band,
      subLevel: userProfiles.subLevel,
      thetaOverall: userProfiles.thetaOverall,
    })
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId));
  const [streak] = await db.select().from(streaks).where(eq(streaks.userId, userId));
  const [wallet] = await db
    .select({ pearls: wallets.pearls })
    .from(wallets)
    .where(eq(wallets.userId, userId));
  const [totals] = await db
    .select({ total: userXpTotals.totalXp })
    .from(userXpTotals)
    .where(eq(userXpTotals.userId, userId));
  const [due] = await db
    .select({ n: count() })
    .from(srsCards)
    .where(
      and(
        eq(srsCards.userId, userId),
        lte(srsCards.dueAt, args.nowIso),
        ne(srsCards.state, 'new'),
        ne(srsCards.state, 'suspended'),
      ),
    );
  return {
    today: {
      xp: day?.xp ?? 0,
      goalXp: day?.goalXp ?? profile?.goalXp ?? null,
      goalMet: day?.goalMet ?? false,
      lessons: day?.lessons ?? 0,
      reviews: day?.reviews ?? 0,
    },
    streak:
      streak === undefined
        ? null
        : {
            currentLength: streak.currentLength,
            longestLength: streak.longestLength,
            lastActiveDate: streak.lastActiveDate,
            freezesHeld: streak.freezesHeld,
            repairAvailableUntil: iso(streak.repairAvailableUntil),
            previousLengthForRepair: streak.previousLengthForRepair,
          },
    pearls: wallet?.pearls ?? 0,
    totalXp: Number(totals?.total ?? 0),
    dueReviews: due?.n ?? 0,
    nextLessonId: await findNextLesson(db, userId),
    level:
      profile === undefined
        ? null
        : { band: profile.band, subLevel: profile.subLevel, thetaOverall: profile.thetaOverall },
  };
}
