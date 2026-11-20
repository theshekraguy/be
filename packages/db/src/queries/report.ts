/**
 * The rows behind `GET /v1/me/report` (AQ27) — ring 3. Reads only.
 *
 * The window, the minute cap, maturity and `focusNext` are the engine's
 * (`buildReport`). This file fetches. XP is filtered on the local day stored on
 * the ledger, not on a timestamp converted with today's offset. Sessions are read
 * from a window widened by `REPORT.fetchMarginHours` on both sides, because each
 * session is placed with its own recorded offset. Reviews use the exact window:
 * a review stores no offset, so the request offset is the right one. A sense's
 * first review is the earliest across every direction, and only senses whose
 * first review is at or after the widened start are returned; the engine still
 * cuts to the exact local day.
 */
import { and, eq, gte, isNotNull, lt, lte, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { streaks, xpEvents } from '../schema/gamification.js';
import { abilityEstimates, lessonSessions, srsCards, srsReviews } from '../schema/learning.js';

/** `timestamptz` comes back as Postgres text or a Date; the engine wants ISO 8601. */
function iso(v: string | Date): string {
  return new Date(v).toISOString();
}

export interface ReportRows {
  readonly xp: readonly { readonly localDate: string; readonly amount: number }[];
  readonly sessions: readonly {
    readonly startedAt: string;
    readonly completedAt: string;
    readonly tzOffsetMinutes: number | null;
  }[];
  readonly reviews: readonly { readonly reviewedAt: string; readonly rating: number }[];
  readonly wordSenseFirstReviews: readonly { readonly reviewedAt: string }[];
  readonly wordSenseCards: readonly {
    readonly wordSenseId: string;
    readonly scheduledDays: number | null;
  }[];
  readonly abilities: readonly {
    readonly skillKey: string;
    readonly theta: number;
    readonly observations: number;
  }[];
  readonly streak: {
    readonly currentLength: number;
    readonly lastActiveDate: string | null;
    readonly freezesHeld: number;
  } | null;
}

export async function loadReport(
  db: Database,
  args: {
    readonly userId: string;
    readonly from: string;
    readonly to: string;
    /** Inclusive start of `from`, UTC. Reviews use this exact edge. */
    readonly fromIso: string;
    /** Exclusive start of the day after `to`, UTC. Reviews use this exact edge. */
    readonly toIso: string;
    /** `fromIso` minus the fetch margin. Sessions and first reviews use this. */
    readonly widenedFromIso: string;
    /** `toIso` plus the fetch margin. Sessions use this; the engine cuts the day. */
    readonly widenedToIso: string;
  },
): Promise<ReportRows> {
  const { userId } = args;
  const xp = await db
    .select({ localDate: xpEvents.localDate, amount: xpEvents.amount })
    .from(xpEvents)
    .where(
      and(
        eq(xpEvents.userId, userId),
        gte(xpEvents.localDate, args.from),
        lte(xpEvents.localDate, args.to),
      ),
    );
  const sessions = await db
    .select({
      startedAt: lessonSessions.startedAt,
      completedAt: lessonSessions.completedAt,
      tzOffsetMinutes: lessonSessions.clientTzOffsetMinutes,
    })
    .from(lessonSessions)
    .where(
      and(
        eq(lessonSessions.userId, userId),
        isNotNull(lessonSessions.completedAt),
        gte(lessonSessions.completedAt, args.widenedFromIso),
        lt(lessonSessions.completedAt, args.widenedToIso),
      ),
    );
  const reviews = await db
    .select({ reviewedAt: srsReviews.reviewedAt, rating: srsReviews.rating })
    .from(srsReviews)
    .where(
      and(
        eq(srsReviews.userId, userId),
        gte(srsReviews.reviewedAt, args.fromIso),
        lt(srsReviews.reviewedAt, args.toIso),
      ),
    );
  // One timestamp per word sense, the earliest across every direction. The lower
  // bound drops senses first reviewed years ago; the engine still applies the
  // exact local day. Skill, phoneme and collocation cards have no word sense.
  const firsts = await db
    .select({ reviewedAt: sql<string | Date | null>`min(${srsReviews.reviewedAt})` })
    .from(srsReviews)
    .innerJoin(srsCards, eq(srsReviews.cardId, srsCards.id))
    .where(
      and(
        eq(srsReviews.userId, userId),
        eq(srsCards.userId, userId),
        isNotNull(srsCards.wordSenseId),
      ),
    )
    .groupBy(srsCards.wordSenseId)
    .having(sql`min(${srsReviews.reviewedAt}) >= ${args.widenedFromIso}`);
  const cards = await db
    .select({ wordSenseId: srsCards.wordSenseId, scheduledDays: srsCards.scheduledDays })
    .from(srsCards)
    .where(and(eq(srsCards.userId, userId), isNotNull(srsCards.wordSenseId)));
  const abilities = await db
    .select({
      skillKey: abilityEstimates.skillKey,
      theta: abilityEstimates.theta,
      observations: abilityEstimates.observations,
    })
    .from(abilityEstimates)
    .where(eq(abilityEstimates.userId, userId));
  const [streak] = await db
    .select({
      currentLength: streaks.currentLength,
      lastActiveDate: streaks.lastActiveDate,
      freezesHeld: streaks.freezesHeld,
    })
    .from(streaks)
    .where(eq(streaks.userId, userId));

  return {
    xp,
    sessions: sessions.flatMap((s) =>
      s.completedAt === null
        ? []
        : [
            {
              startedAt: iso(s.startedAt),
              completedAt: iso(s.completedAt),
              tzOffsetMinutes: s.tzOffsetMinutes,
            },
          ],
    ),
    reviews: reviews.map((r) => ({ reviewedAt: iso(r.reviewedAt), rating: r.rating })),
    wordSenseFirstReviews: firsts.flatMap((row) =>
      row.reviewedAt === null ? [] : [{ reviewedAt: iso(row.reviewedAt) }],
    ),
    wordSenseCards: cards.flatMap((c) =>
      c.wordSenseId === null
        ? []
        : [{ wordSenseId: c.wordSenseId, scheduledDays: c.scheduledDays }],
    ),
    abilities,
    streak: streak === undefined ? null : streak,
  };
}
