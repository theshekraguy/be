/**
 * Daily quests — ring 3. `07 §9.6`, `03 GM-8`, T-038b.
 *
 * Assignment is lazy and idempotent: the first read of a local day draws three quests
 * (the engine decides which) and inserts them; `UNIQUE (user_id, quest_id, local_date)`
 * makes a racing second read a no-op. Progress is never counted here — it is derived
 * from the day's ledgers on read (`07 §15` GQ20). The chest is a reward and goes
 * through the same `loadDay` + `persistRewards` as every other one.
 */
import { and, asc, count, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { quests, userQuests, xpEvents, userXpDaily } from '../schema/gamification.js';
import { userProfiles } from '../schema/identity.js';
import { translations } from '../schema/translations.js';
import {
  loadDay,
  persistRewards,
  type DayArgs,
  type DayState,
  type RewardWrites,
  type Tx,
} from './completion.js';
import { CONTENT_LOCALE } from '../contentLocale.js';

export interface QuestPoolRow {
  readonly id: string;
  readonly slug: string;
  readonly metric: string;
  readonly weight: number;
  readonly minBand: 'beginner' | 'medium' | 'advanced' | null;
}

export interface AssignedQuest {
  readonly id: string;
  readonly questId: string;
  readonly metric: string;
  readonly target: number;
  readonly rewardPearls: number;
  readonly claimedAt: string | null;
  readonly title: { readonly bn: string; readonly en: string };
}

export interface QuestDayRow {
  readonly lessons: number;
  readonly xp: number;
  readonly reviews: number;
  readonly perfectLessons: number;
}

export interface DrawContext {
  readonly pool: readonly QuestPoolRow[];
  readonly band: 'beginner' | 'medium' | 'advanced';
  readonly failedTwiceIds: readonly string[];
}

/**
 * Today's quests, drawing them first if this is the day's first read. `draw` returns
 * the chosen quest ids; `tracked` filters the pool to metrics the server can count.
 */
export async function assignDailyQuests(
  db: Database,
  args: {
    readonly userId: string;
    readonly localDate: string;
    readonly weekAgo: string;
    readonly tracked: readonly string[];
    readonly draw: (ctx: DrawContext) => readonly string[];
  },
): Promise<AssignedQuest[]> {
  const existing = await listAssigned(db, args.userId, args.localDate);
  if (existing.length > 0) return existing;

  const pool = await db
    .select({
      id: quests.id,
      slug: quests.slug,
      metric: quests.metric,
      weight: quests.weight,
      minBand: quests.minBand,
    })
    .from(quests)
    .where(
      and(
        eq(quests.scope, 'daily'),
        eq(quests.status, 'live'),
        inArray(quests.metric, [...args.tracked]),
        // A quest a learner cannot read is not served: both titles must be live (I1).
        sql`(SELECT count(*) FROM ${translations} t
              WHERE t.entity_type = 'quest' AND t.entity_id = ${quests.id}
                AND t.field = 'title' AND t.status = 'live'
                AND t.locale IN (${CONTENT_LOCALE.bn}, ${CONTENT_LOCALE.en})) = 2`,
      ),
    )
    .orderBy(asc(quests.id));
  if (pool.length === 0) return [];

  const [profile] = await db
    .select({ band: userProfiles.band })
    .from(userProfiles)
    .where(eq(userProfiles.userId, args.userId))
    .limit(1);

  // `07 §9.6`: a quest left incomplete on two days of the last seven is not dangled again.
  const failed = await db
    .select({ questId: userQuests.questId, n: count() })
    .from(userQuests)
    .where(
      and(
        eq(userQuests.userId, args.userId),
        gte(userQuests.localDate, args.weekAgo),
        lt(userQuests.localDate, args.localDate),
        isNull(userQuests.completedAt),
      ),
    )
    .groupBy(userQuests.questId);

  const chosen = new Set(
    args.draw({
      pool,
      band: profile?.band ?? 'beginner',
      failedTwiceIds: failed.filter((f) => f.n >= 2).map((f) => f.questId),
    }),
  );
  const rows = pool.filter((q) => chosen.has(q.id));
  if (rows.length > 0) {
    const targets = await db
      .select({ id: quests.id, target: quests.target })
      .from(quests)
      .where(
        inArray(
          quests.id,
          rows.map((r) => r.id),
        ),
      );
    await db
      .insert(userQuests)
      .values(
        targets.map((t) => ({
          userId: args.userId,
          questId: t.id,
          localDate: args.localDate,
          target: t.target,
        })),
      )
      .onConflictDoNothing();
  }
  return listAssigned(db, args.userId, args.localDate);
}

async function listAssigned(
  db: Database | Tx,
  userId: string,
  localDate: string,
): Promise<AssignedQuest[]> {
  const rows = await db
    .select({
      id: userQuests.id,
      questId: userQuests.questId,
      metric: quests.metric,
      target: userQuests.target,
      rewardPearls: quests.rewardPearls,
      claimedAt: userQuests.claimedAt,
      titleBn: sql<string>`(SELECT value FROM ${translations} t WHERE t.entity_type = 'quest'
        AND t.entity_id = ${quests.id} AND t.field = 'title' AND t.locale = ${CONTENT_LOCALE.bn})`,
      titleEn: sql<string>`(SELECT value FROM ${translations} t WHERE t.entity_type = 'quest'
        AND t.entity_id = ${quests.id} AND t.field = 'title' AND t.locale = ${CONTENT_LOCALE.en})`,
    })
    .from(userQuests)
    .innerJoin(quests, eq(quests.id, userQuests.questId))
    .where(and(eq(userQuests.userId, userId), eq(userQuests.localDate, localDate)))
    .orderBy(asc(userQuests.id));
  return rows.map(({ titleBn, titleEn, ...r }) => ({ ...r, title: { bn: titleBn, en: titleEn } }));
}

/** The day, as quest progress reads it: rollups plus perfect lessons from the XP ledger. */
export async function questDay(
  db: Database | Tx,
  userId: string,
  localDate: string,
): Promise<QuestDayRow> {
  const [daily] = await db
    .select({ lessons: userXpDaily.lessons, xp: userXpDaily.xp, reviews: userXpDaily.reviews })
    .from(userXpDaily)
    .where(and(eq(userXpDaily.userId, userId), eq(userXpDaily.localDate, localDate)))
    .limit(1);
  const [perfect] = await db
    .select({ n: count() })
    .from(xpEvents)
    .where(
      and(
        eq(xpEvents.userId, userId),
        eq(xpEvents.localDate, localDate),
        eq(xpEvents.source, 'perfect'),
      ),
    );
  return {
    lessons: daily?.lessons ?? 0,
    xp: daily?.xp ?? 0,
    reviews: daily?.reviews ?? 0,
    perfectLessons: perfect?.n ?? 0,
  };
}

export type ClaimChestOutcome =
  | { readonly kind: 'claimed'; readonly day: DayState; readonly writes: RewardWrites }
  | { readonly kind: 'not_assigned' }
  | { readonly kind: 'already_claimed' }
  | { readonly kind: 'incomplete' };

/**
 * Opens the chest. One transaction: take the learner lock, lock today's quest rows,
 * check them against the derived progress (`complete` decides), mark them claimed and
 * completed, and append the reward. A second claim finds them claimed and pays nothing.
 */
export async function claimDailyChest(
  db: Database,
  args: DayArgs & {
    readonly tzOffsetMinutes: number;
    readonly idempotencyKey: string;
    readonly at: string;
    readonly complete: (assigned: readonly AssignedQuest[], day: QuestDayRow) => boolean;
    readonly decide: (day: DayState) => RewardWrites;
  },
): Promise<ClaimChestOutcome> {
  return db.transaction(async (tx) => {
    const day = await loadDay(tx, args);
    const locked = await tx
      .select({ id: userQuests.id, claimedAt: userQuests.claimedAt })
      .from(userQuests)
      .where(and(eq(userQuests.userId, args.userId), eq(userQuests.localDate, args.localDate)))
      .for('update');
    if (locked.length === 0) return { kind: 'not_assigned' };
    if (locked.some((q) => q.claimedAt !== null)) return { kind: 'already_claimed' };

    const assigned = await listAssigned(tx, args.userId, args.localDate);
    if (!args.complete(assigned, await questDay(tx, args.userId, args.localDate))) {
      return { kind: 'incomplete' };
    }

    await tx
      .update(userQuests)
      .set({
        claimedAt: args.at,
        completedAt: sql`COALESCE(${userQuests.completedAt}, ${args.at})`,
        progress: sql`${userQuests.target}`,
      })
      .where(and(eq(userQuests.userId, args.userId), eq(userQuests.localDate, args.localDate)));

    const writes = args.decide(day);
    const first = locked[0];
    if (first === undefined) throw new Error('unreachable: locked is non-empty');
    await persistRewards(
      tx,
      {
        userId: args.userId,
        localDate: args.localDate,
        tzOffsetMinutes: args.tzOffsetMinutes,
        idempotencyKey: args.idempotencyKey,
        at: args.at,
        refType: 'daily_chest',
        refId: first.id,
        lessons: 0,
        reviews: 0,
      },
      { tree: day.tree, pearls: day.pearls, newlyMatured: [] },
      writes,
    );
    return { kind: 'claimed', day, writes };
  });
}

/** Records that a quest is complete, once — the history `07 §9.6`'s "failed twice" reads. */
export async function markQuestsComplete(
  db: Database,
  userId: string,
  localDate: string,
  userQuestIds: readonly string[],
  at: string,
): Promise<void> {
  if (userQuestIds.length === 0) return;
  await db
    .update(userQuests)
    .set({ completedAt: at, progress: sql`${userQuests.target}` })
    .where(
      and(
        eq(userQuests.userId, userId),
        eq(userQuests.localDate, localDate),
        inArray(userQuests.id, [...userQuestIds]),
        isNull(userQuests.completedAt),
      ),
    );
}
