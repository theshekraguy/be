/**
 * The `tree-wilt` job's reads and write — `07 §13.3`, `06 §13`, `24 §5` P92. Ring 3.
 *
 * The job replays each learner's recent days through the engine's `vigourFromHistory`.
 * These functions load those days from the streak ledger and store the result on
 * `trees.vigour`. `streak_events` is append-only and is only READ. Nothing here touches
 * GP, stage, word count or the journal (I4).
 */
import { and, desc, eq, gte, inArray, lt, max, ne, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { streakEvents, streaks, trees, xpEvents } from '../schema/gamification.js';

/** A learner with at least one tree, and what the job needs to know their today. */
export interface WiltLearnerRow {
  readonly userId: string;
  /** Their latest local active day (`streaks.last_active_date`), or null. */
  readonly lastActiveDate: string | null;
  readonly freezesHeld: number;
  /** The offset recorded on their newest XP event — never the server's zone. Null: no XP yet. */
  readonly tzOffsetMinutes: number | null;
  readonly minVigour: number;
  readonly maxVigour: number;
}

export async function listWiltLearners(db: Database): Promise<WiltLearnerRow[]> {
  const latestOffset = db
    .select({ tz: xpEvents.tzOffsetMinutes })
    .from(xpEvents)
    .where(eq(xpEvents.userId, trees.userId))
    .orderBy(desc(xpEvents.createdAt))
    .limit(1);
  const rows = await db
    .select({
      userId: trees.userId,
      lastActiveDate: streaks.lastActiveDate,
      freezesHeld: sql<number>`coalesce(${streaks.freezesHeld}, 0)::int`,
      tzOffsetMinutes: sql<number | null>`(${latestOffset})::int`,
      minVigour: sql<number>`min(${trees.vigour})::int`,
      maxVigour: sql<number>`max(${trees.vigour})::int`,
    })
    .from(trees)
    .leftJoin(streaks, eq(streaks.userId, trees.userId))
    .groupBy(trees.userId, streaks.lastActiveDate, streaks.freezesHeld);
  return rows;
}

/** The streak-ledger kinds that mean "a lesson or a review that day". */
const ACTIVE_KINDS = ['extended', 'broken'] as const;

export interface WiltDayRow {
  readonly userId: string;
  readonly localDate: string;
  readonly kind: 'extended' | 'broken' | 'frozen' | 'vacation';
}

/** Active, frozen and vacation days on or after `from`, for these learners. */
export async function listWiltDays(
  db: Database,
  userIds: readonly string[],
  from: string,
): Promise<WiltDayRow[]> {
  if (userIds.length === 0) return [];
  const rows = await db
    .selectDistinct({
      userId: streakEvents.userId,
      localDate: streakEvents.localDate,
      kind: streakEvents.kind,
    })
    .from(streakEvents)
    .where(
      and(
        inArray(streakEvents.userId, [...userIds]),
        gte(streakEvents.localDate, from),
        inArray(streakEvents.kind, [...ACTIVE_KINDS, 'frozen', 'vacation']),
      ),
    );
  return rows as WiltDayRow[];
}

/** Each learner's last active day before `from`; a learner with none is absent. */
export async function lastActiveBefore(
  db: Database,
  userIds: readonly string[],
  from: string,
): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const rows = await db
    .select({ userId: streakEvents.userId, day: max(streakEvents.localDate) })
    .from(streakEvents)
    .where(
      and(
        inArray(streakEvents.userId, [...userIds]),
        lt(streakEvents.localDate, from),
        inArray(streakEvents.kind, [...ACTIVE_KINDS]),
      ),
    )
    .groupBy(streakEvents.userId);
  return new Map(rows.flatMap((r) => (r.day === null ? [] : [[r.userId, r.day] as const])));
}

/**
 * Stores each learner's vigour on every one of their trees — the forest wilts and
 * recovers together. Only rows whose value changes are written. One UPDATE per distinct
 * value (vigour moves in 5-point steps, so at most 13). Returns the trees updated.
 */
export async function setForestVigour(
  db: Database,
  vigourByUser: ReadonlyMap<string, number>,
): Promise<number> {
  const byValue = new Map<number, string[]>();
  for (const [userId, vigour] of vigourByUser) {
    byValue.set(vigour, [...(byValue.get(vigour) ?? []), userId]);
  }
  let updated = 0;
  for (const [vigour, userIds] of byValue) {
    const rows = await db
      .update(trees)
      .set({ vigour })
      .where(and(inArray(trees.userId, userIds), ne(trees.vigour, vigour)))
      .returning({ id: trees.id });
    updated += rows.length;
  }
  return updated;
}
