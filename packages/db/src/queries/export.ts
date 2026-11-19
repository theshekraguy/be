/**
 * The learner's own data, for export — `03 ON-10`, `05 §10`, T-058. Ring 3: reads
 * only, one learner, no decisions. Ring 2 shapes it into the `ExportBundle` contract.
 */
import { and, asc, eq } from 'drizzle-orm';
import type { Database } from '../client.js';
import { wordSenses, words } from '../schema/curriculum.js';
import {
  achievements,
  streaks,
  treeWordJournal,
  trees,
  userAchievements,
  userXpTotals,
  wallets,
} from '../schema/gamification.js';
import { userProfiles, users } from '../schema/identity.js';
import { lessonProgress, srsCards } from '../schema/learning.js';

/** `timestamptz` comes back as Postgres text; the contract is ISO 8601. */
const iso = (v: string | null | undefined): string | null =>
  v === null || v === undefined ? null : new Date(v).toISOString();

export async function exportLearnerData(db: Database, userId: string) {
  const [account] = await db
    .select({
      id: users.id,
      email: users.email,
      isGuest: users.isGuest,
      createdAt: users.createdAt,
      locale: users.uiLocale,
      displayName: userProfiles.displayName,
    })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  if (account === undefined) return null;

  const [xp] = await db
    .select({ total: userXpTotals.totalXp })
    .from(userXpTotals)
    .where(eq(userXpTotals.userId, userId));
  const [wallet] = await db
    .select({ pearls: wallets.pearls })
    .from(wallets)
    .where(eq(wallets.userId, userId));
  const [streak] = await db
    .select({ current: streaks.currentLength, longest: streaks.longestLength })
    .from(streaks)
    .where(eq(streaks.userId, userId));

  const lessons = await db
    .select({
      lessonId: lessonProgress.lessonId,
      timesCompleted: lessonProgress.timesCompleted,
      bestAccuracy: lessonProgress.bestAccuracy,
      lastCompletedAt: lessonProgress.lastCompletedAt,
    })
    .from(lessonProgress)
    .where(eq(lessonProgress.userId, userId))
    .orderBy(asc(lessonProgress.lessonId));

  const treeRows = await db
    .select({
      id: trees.id,
      species: trees.species,
      ordinal: trees.ordinal,
      gp: trees.gp,
      stage: trees.stage,
      startedAt: trees.startedAt,
      completedAt: trees.completedAt,
    })
    .from(trees)
    .where(eq(trees.userId, userId))
    .orderBy(asc(trees.ordinal));

  const unlocked = await db
    .select({ key: achievements.slug, unlockedAt: userAchievements.unlockedAt })
    .from(userAchievements)
    .innerJoin(achievements, eq(achievements.id, userAchievements.achievementId))
    .where(eq(userAchievements.userId, userId))
    .orderBy(asc(achievements.ordinal));

  const cards = await db
    .select({
      id: srsCards.id,
      lemma: words.lemma,
      direction: srsCards.direction,
      state: srsCards.state,
      due: srsCards.dueAt,
      reps: srsCards.reps,
      lapses: srsCards.lapses,
      maturedAt: srsCards.maturedAt,
    })
    .from(srsCards)
    .leftJoin(wordSenses, eq(wordSenses.id, srsCards.wordSenseId))
    .leftJoin(words, eq(words.id, wordSenses.wordId))
    .where(eq(srsCards.userId, userId))
    .orderBy(asc(srsCards.id));

  const journal = await db
    .select({
      lemma: words.lemma,
      treeOrdinal: trees.ordinal,
      maturedAt: treeWordJournal.maturedAt,
    })
    .from(treeWordJournal)
    .innerJoin(trees, and(eq(trees.id, treeWordJournal.treeId), eq(trees.userId, userId)))
    .innerJoin(words, eq(words.id, treeWordJournal.wordId))
    .orderBy(asc(treeWordJournal.maturedAt));

  return {
    account: {
      ...account,
      displayName: account.displayName ?? '',
      createdAt: iso(account.createdAt) ?? '',
    },
    totalXp: Number(xp?.total ?? 0),
    pearls: wallet?.pearls ?? 0,
    streak: { current: streak?.current ?? 0, longest: streak?.longest ?? 0 },
    lessons: lessons.map((l) => ({ ...l, lastCompletedAt: iso(l.lastCompletedAt) })),
    trees: treeRows.map((t) => ({
      species: t.species,
      ordinal: t.ordinal,
      gp: t.gp,
      stage: t.stage,
      startedAt: iso(t.startedAt) ?? '',
      completedAt: iso(t.completedAt),
    })),
    achievements: unlocked.flatMap((a) =>
      a.unlockedAt === null ? [] : [{ key: a.key, unlockedAt: iso(a.unlockedAt) ?? '' }],
    ),
    srsCards: cards.map((c) => ({ ...c, due: iso(c.due), maturedAt: iso(c.maturedAt) })),
    wordJournal: journal.map((j) => ({ ...j, maturedAt: iso(j.maturedAt) ?? '' })),
  };
}

export type LearnerExport = NonNullable<Awaited<ReturnType<typeof exportLearnerData>>>;
