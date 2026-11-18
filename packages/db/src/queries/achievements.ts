/**
 * Achievements — ring 3. `03 GM-10`, T-039.
 *
 * Nothing here decides an unlock: `newlyUnlocked` (the engine) does, from the snapshot
 * this file reads. An unlock is recorded once — `user_achievements`' primary key — and
 * its pearls are paid once, keyed `achievement:<id>` on the wallet ledger, under the
 * same learner lock every other reward takes (`loadDay`), so a wallet balance can
 * never be computed from a stale read.
 */
import { and, asc, count, countDistinct, eq, isNotNull, max, ne, sum } from 'drizzle-orm';
import type { Database } from '../client.js';
import {
  achievements,
  streaks,
  treeWordJournal,
  trees,
  userAchievements,
  userXpDaily,
  walletTransactions,
  wallets,
  xpEvents,
} from '../schema/gamification.js';
import { srsCards } from '../schema/learning.js';
import { loadDay, type DayArgs, type Tx } from './completion.js';

export interface AchievementRow {
  readonly id: string;
  readonly slug: string;
  readonly category: string;
  readonly tier: number;
  readonly titleKey: string;
  readonly metric: string;
  readonly threshold: number;
  readonly rewardPearls: number;
  readonly unlockedAt: string | null;
}

/** Every live achievement, with this learner's unlock time, in display order. */
export async function listAchievements(
  db: Database | Tx,
  userId: string,
): Promise<AchievementRow[]> {
  const rows = await db
    .select({
      id: achievements.id,
      slug: achievements.slug,
      category: achievements.category,
      tier: achievements.tier,
      titleKey: achievements.titleKey,
      criteria: achievements.criteria,
      rewardPearls: achievements.rewardPearls,
      unlockedAt: userAchievements.unlockedAt,
    })
    .from(achievements)
    .leftJoin(
      userAchievements,
      and(eq(userAchievements.achievementId, achievements.id), eq(userAchievements.userId, userId)),
    )
    .where(eq(achievements.status, 'live'))
    .orderBy(asc(achievements.ordinal), asc(achievements.slug));
  return rows.map(({ criteria, ...r }) => {
    const c = (criteria ?? {}) as { metric?: unknown; threshold?: unknown };
    return {
      ...r,
      metric: typeof c.metric === 'string' ? c.metric : '',
      threshold: typeof c.threshold === 'number' ? c.threshold : 0,
    };
  });
}

/**
 * The learner's totals that achievements read. Metrics with no source in v0.1
 * (units, Mistake Ledger exits, reading passages, grammar topics) are 0.
 */
export async function achievementSnapshot(
  db: Database | Tx,
  userId: string,
): Promise<Record<string, number>> {
  const [daily] = await db
    .select({ lessons: sum(userXpDaily.lessons), reviews: sum(userXpDaily.reviews) })
    .from(userXpDaily)
    .where(eq(userXpDaily.userId, userId));
  const [goalDays] = await db
    .select({ n: count() })
    .from(userXpDaily)
    .where(and(eq(userXpDaily.userId, userId), eq(userXpDaily.goalMet, true)));
  const [perfect] = await db
    .select({ n: count() })
    .from(xpEvents)
    .where(and(eq(xpEvents.userId, userId), eq(xpEvents.source, 'perfect')));
  const [words] = await db
    .select({ n: countDistinct(srsCards.wordSenseId) })
    .from(srsCards)
    .where(
      and(eq(srsCards.userId, userId), isNotNull(srsCards.wordSenseId), ne(srsCards.state, 'new')),
    );
  const [streak] = await db
    .select({ n: streaks.longestLength })
    .from(streaks)
    .where(eq(streaks.userId, userId));
  const [journal] = await db
    .select({ n: count() })
    .from(treeWordJournal)
    .innerJoin(trees, eq(trees.id, treeWordJournal.treeId))
    .where(eq(trees.userId, userId));
  const [forest] = await db
    .select({ stage: max(trees.stage), done: count(trees.completedAt) })
    .from(trees)
    .where(eq(trees.userId, userId));

  return {
    lessons_completed: Number(daily?.lessons ?? 0),
    words_introduced: words?.n ?? 0,
    perfect_lessons: perfect?.n ?? 0,
    srs_reviews: Number(daily?.reviews ?? 0),
    longest_streak: streak?.n ?? 0,
    goal_days: goalDays?.n ?? 0,
    journal_words: journal?.n ?? 0,
    max_tree_stage: forest?.stage ?? 0,
    trees_completed: forest?.done ?? 0,
    units_completed: 0,
    mistake_ledger_exits: 0,
    reading_passages: 0,
    grammar_topics: 0,
  };
}

export interface UnlockArgs extends DayArgs {
  readonly at: string;
  /** The engine's decision: ids to unlock, given the defs, the snapshot and what is unlocked. */
  readonly decide: (
    defs: readonly AchievementRow[],
    snapshot: Record<string, number>,
    unlocked: ReadonlySet<string>,
  ) => readonly string[];
}

/** Unlocks what `decide` returns and pays each one's pearls once. Returns the ids unlocked now. */
export async function unlockAchievements(db: Database, args: UnlockArgs): Promise<string[]> {
  return db.transaction(async (tx) => {
    const day = await loadDay(tx, args); // the learner lock; also the wallet balance
    const defs = await listAchievements(tx, args.userId);
    const unlocked = new Set(defs.filter((d) => d.unlockedAt !== null).map((d) => d.id));
    const ids = args.decide(defs, await achievementSnapshot(tx, args.userId), unlocked);
    if (ids.length === 0) return [];

    const byId = new Map(defs.map((d) => [d.id, d]));
    const inserted = await tx
      .insert(userAchievements)
      .values(
        ids.map((id) => ({
          userId: args.userId,
          achievementId: id,
          progress: byId.get(id)?.threshold ?? 0,
          unlockedAt: args.at,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: userAchievements.achievementId });

    let balance = day.pearls;
    const paid = inserted
      .map((r) => byId.get(r.id))
      .filter((d): d is AchievementRow => d !== undefined && d.rewardPearls > 0)
      .map((d) => {
        balance += d.rewardPearls;
        return {
          userId: args.userId,
          delta: d.rewardPearls,
          balanceAfter: balance,
          reason: 'achievement',
          refType: 'achievement',
          refId: d.id,
          idempotencyKey: `achievement:${d.id}`,
        };
      });
    if (paid.length > 0) {
      await tx.insert(walletTransactions).values(paid).onConflictDoNothing();
      await tx
        .insert(wallets)
        .values({ userId: args.userId, pearls: balance })
        .onConflictDoUpdate({ target: wallets.userId, set: { pearls: balance } });
    }
    return inserted.map((r) => r.id);
  });
}
