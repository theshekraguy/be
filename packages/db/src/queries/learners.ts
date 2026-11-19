/**
 * Learner support reads — `20 §5.3` screen 3, T-073, AQ25. Ring 3, read-only.
 * Every caller is an admin endpoint that audits the read (CLAUDE.md §10).
 */
import { and, count, countDistinct, eq, gt, ilike, isNull } from 'drizzle-orm';
import type { Database } from '../client.js';
import { streaks, trees, treeWordJournal, userXpTotals, wallets } from '../schema/gamification.js';
import { userProfiles, users } from '../schema/identity.js';
import { lessonProgress, mistakes } from '../schema/learning.js';
import { escapeLike } from './admin.js';

export type LearnerMatch = 'id' | 'email' | 'username';

export interface LearnerRow {
  readonly id: string;
  readonly displayName: string;
  readonly username: string | null;
  readonly email: string | null;
  readonly isGuest: boolean;
  readonly status: 'active' | 'suspended' | 'deleted';
  readonly createdAt: string;
  readonly lastActiveAt: string | null;
}

const learnerCols = {
  id: users.id,
  displayName: userProfiles.displayName,
  username: users.username,
  email: users.email,
  isGuest: users.isGuest,
  status: users.status,
  createdAt: users.createdAt,
  lastActiveAt: users.lastActiveAt,
};

/** Exact id, exact email (case-insensitive, `citext`) or a literal username prefix. */
export async function findLearners(
  db: Database,
  a: { readonly match: LearnerMatch; readonly value: string; readonly limit: number },
): Promise<LearnerRow[]> {
  const where =
    a.match === 'id'
      ? eq(users.id, a.value)
      : a.match === 'email'
        ? eq(users.email, a.value)
        : ilike(users.username, `${escapeLike(a.value)}%`);
  return db
    .select(learnerCols)
    .from(users)
    .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(where)
    .orderBy(users.createdAt)
    .limit(a.limit);
}

export interface LearnerSummary extends LearnerRow {
  readonly band: 'beginner' | 'medium' | 'advanced';
  readonly subLevel: number;
  readonly xp: number;
  readonly pearls: number;
  readonly lessonsCompleted: number;
  readonly openMistakes: number;
  readonly streakCurrent: number;
  readonly streakLongest: number;
  readonly streakLastActiveDate: string | null;
  readonly trees: number;
  readonly maturedWords: number;
}

/** Everything a support conversation needs about one learner, or null. Rollups only. */
export async function loadLearnerSummary(
  db: Database,
  userId: string,
): Promise<LearnerSummary | null> {
  const [row] = await db
    .select({ ...learnerCols, band: userProfiles.band, subLevel: userProfiles.subLevel })
    .from(users)
    .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(eq(users.id, userId));
  if (row === undefined) return null;

  const [xp] = await db
    .select({ total: userXpTotals.totalXp })
    .from(userXpTotals)
    .where(eq(userXpTotals.userId, userId));
  const [wallet] = await db
    .select({ pearls: wallets.pearls })
    .from(wallets)
    .where(eq(wallets.userId, userId));
  const [lessonsDone] = await db
    .select({ n: count() })
    .from(lessonProgress)
    .where(and(eq(lessonProgress.userId, userId), gt(lessonProgress.timesCompleted, 0)));
  const [open] = await db
    .select({ n: count() })
    .from(mistakes)
    .where(and(eq(mistakes.userId, userId), isNull(mistakes.resolvedAt)));
  const [streak] = await db
    .select({
      current: streaks.currentLength,
      longest: streaks.longestLength,
      last: streaks.lastActiveDate,
    })
    .from(streaks)
    .where(eq(streaks.userId, userId));
  // A journal row belongs to a tree, and the tree to the learner.
  const [forest] = await db
    .select({ trees: countDistinct(trees.id), words: count(treeWordJournal.wordId) })
    .from(trees)
    .leftJoin(treeWordJournal, eq(treeWordJournal.treeId, trees.id))
    .where(eq(trees.userId, userId));

  return {
    ...row,
    xp: Number(xp?.total ?? 0),
    pearls: wallet?.pearls ?? 0,
    lessonsCompleted: lessonsDone?.n ?? 0,
    openMistakes: open?.n ?? 0,
    streakCurrent: streak?.current ?? 0,
    streakLongest: streak?.longest ?? 0,
    streakLastActiveDate: streak?.last ?? null,
    trees: forest?.trees ?? 0,
    maturedWords: forest?.words ?? 0,
  };
}
