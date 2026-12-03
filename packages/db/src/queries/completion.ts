/**
 * Lesson completion — ring 3. `05 §4.4` `POST …/complete`.
 *
 * One transaction does all of it, in this order:
 *
 * 1. **Claim the session.** `UPDATE … SET completed_at WHERE completed_at IS NULL`.
 *    Only one caller can win it, so a retried or replayed `complete` can never award
 *    twice — whatever the in-memory idempotency cache remembers after a restart.
 * 2. **Lock the learner** (their `streaks` row, `FOR UPDATE`). Two sessions finishing
 *    at once would otherwise both read "100 GP today" and both award 10 past the cap.
 * 3. **Load the day**, hand it to `decide` (ring 2 calls the engine), and
 * 4. **append** every ledger row it returns, then derive the rollups.
 *
 * Nothing here decides an amount. The ledgers (`xp_events`, `gp_events`,
 * `wallet_transactions`, `tree_word_journal`) are INSERT-only (CLAUDE.md §5); the
 * rollups beside them only ever grow.
 */
import { and, asc, count, eq, inArray, isNull, lte, ne, sql, sum } from 'drizzle-orm';
import type { Database } from '../client.js';
import { exercises, lessonWords, lessons, units, wordSenses } from '../schema/curriculum.js';
import {
  gpEvents,
  streakEvents,
  streaks,
  treeStageEvents,
  treeWordJournal,
  trees,
  userForests,
  userXpDaily,
  userXpTotals,
  walletTransactions,
  wallets,
  xpEvents,
} from '../schema/gamification.js';
import { userProfiles, userSettings } from '../schema/identity.js';
import { lessonProgress, lessonSessions, srsCards, srsReviews } from '../schema/learning.js';
import { recordReview, type CardAfter, type ReviewToRecord } from './learn.js';
import type { MistakeWrite } from './mistakes.js';

export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

export interface StreakRow {
  readonly currentLength: number;
  readonly longestLength: number;
  readonly lastActiveDate: string | null;
  readonly freezesHeld: number;
  readonly brokenAt: string | null;
  readonly repairAvailableUntil: string | null;
  readonly previousLengthForRepair: number | null;
  readonly lastRepairAt: string | null;
  /** A freeze was spent on the learner's local `today` (`07 §9.3`). */
  readonly frozeToday: boolean;
}

export interface MaturedWord {
  readonly wordId: string;
  readonly senseId: string;
  readonly cardId: string;
  readonly maturedAt: string;
}

export interface CompletionState {
  readonly session: {
    readonly id: string;
    readonly lessonId: string | null;
    readonly lessonVersion: number | null;
    readonly mode: string;
    readonly itemCount: number;
  };
  /** Server-recorded answers, in the order given. `rating > 1` is a correct answer. */
  readonly ratings: readonly number[];
  /** The same answers with the item each one was for, for first-attempt scoring. */
  readonly answers: readonly { readonly exerciseId: string | null; readonly rating: number }[];
  /** Set only when the session's lesson is a unit checkpoint (`02 §8.2`, GQ25). */
  readonly checkpoint: CheckpointState | null;
  /** Distinct exercises this session answered correctly at least once. */
  readonly itemsAnsweredCorrectly: number;
  /** Words whose card matured in this session and that are in NO tree's journal yet. */
  readonly newlyMatured: readonly MaturedWord[];
  readonly day: {
    readonly xp: number;
    readonly lessons: number;
    readonly reviews: number;
    readonly gpAwarded: number;
    readonly goalXp: number;
  };
  readonly streak: StreakRow;
  readonly onVacation: boolean;
  readonly tree: { readonly id: string; readonly gp: number };
  readonly pearls: number;
  readonly dueReviews: number;
}

/** What GQ25 needs about a checkpoint lesson, read inside the completion transaction. */
export interface CheckpointState {
  readonly lessonId: string;
  /** The checkpoint's own live items, in authoring order. Injected reviews are not in it. */
  readonly itemIds: readonly string[];
  /** A `checkpoint` GP row already exists for an earlier session of this lesson. */
  readonly paidBefore: boolean;
  /** The unit's live teaching lessons and the checkpoint items whose word each teaches. */
  readonly candidates: readonly {
    readonly lessonId: string;
    readonly ordinal: number;
    readonly coversItemIds: readonly string[];
  }[];
}

export interface CompletionWrites {
  readonly xpRows: readonly { readonly source: string; readonly amount: number }[];
  readonly xpTotal: number;
  readonly goalXp: number;
  readonly goalMet: boolean;
  readonly streak: {
    readonly currentLength: number;
    readonly longestLength: number;
    readonly lastActiveDate: string | null;
    readonly freezesHeld: number;
    readonly brokenAt: string | null;
    readonly repairAvailableUntil: string | null;
    readonly previousLengthForRepair: number | null;
    /** Rows for `streak_events`, already decided. */
    readonly events: readonly { readonly kind: 'extended' | 'frozen' | 'broken' }[];
  };
  readonly gpRows: readonly {
    readonly source: string;
    readonly amount: number;
    readonly cappedFrom: number | null;
  }[];
  readonly tree: {
    readonly gpAfter: number;
    readonly stageAfter: number;
    readonly stagesReached: readonly number[];
    readonly completedNow: boolean;
  };
  readonly pearlRows: readonly { readonly reason: string; readonly amount: number }[];
  readonly maxCombo: number;
  readonly accuracy: number;
}

export interface CompleteLessonArgs {
  readonly userId: string;
  readonly sessionId: string;
  readonly completedAt: string;
  readonly localDate: string;
  readonly tzOffsetMinutes: number;
  /** The request's key. Each ledger row gets `<key>:<ledger>:<source>`. */
  readonly idempotencyKey: string;
  readonly newTreeSpecies: 'hijol' | 'koroch' | 'sundari' | 'bot';
  /** For a learner with no profile row yet. From the engine's constants (R5). */
  readonly defaultGoalXp: number;
  readonly decide: (state: CompletionState) => CompletionWrites;
}

export type CompleteLessonOutcome =
  | {
      readonly kind: 'completed';
      readonly state: CompletionState;
      readonly writes: CompletionWrites;
      readonly nextLessonId: string | null;
    }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'already_complete' };

export async function completeLessonSession(
  db: Database,
  args: CompleteLessonArgs,
): Promise<CompleteLessonOutcome> {
  return db.transaction(async (tx) => {
    const claimed = await tx
      .update(lessonSessions)
      .set({ completedAt: args.completedAt })
      .where(
        and(
          eq(lessonSessions.id, args.sessionId),
          eq(lessonSessions.userId, args.userId),
          isNull(lessonSessions.completedAt),
          isNull(lessonSessions.abandonedAt),
        ),
      )
      .returning({
        id: lessonSessions.id,
        lessonId: lessonSessions.lessonId,
        lessonVersion: lessonSessions.lessonVersion,
        mode: lessonSessions.mode,
        itemCount: lessonSessions.itemCount,
      });
    const session = claimed[0];
    if (session === undefined) {
      const existing = await tx
        .select({ id: lessonSessions.id })
        .from(lessonSessions)
        .where(and(eq(lessonSessions.id, args.sessionId), eq(lessonSessions.userId, args.userId)))
        .limit(1);
      return existing.length === 0 ? { kind: 'not_found' } : { kind: 'already_complete' };
    }

    const state = await loadState(tx, args, session);
    const writes = args.decide(state);
    await persist(tx, args, state, writes);
    const nextLessonId = await findNextLesson(tx, args.userId);
    return { kind: 'completed', state, writes, nextLessonId };
  });
}

async function loadState(
  tx: Tx,
  args: CompleteLessonArgs,
  session: CompletionState['session'],
): Promise<CompletionState> {
  const { userId } = args;
  const dayState = await loadDay(tx, args);

  const reviews = await tx
    .select({ rating: srsReviews.rating, exerciseId: srsReviews.exerciseId })
    .from(srsReviews)
    .where(and(eq(srsReviews.userId, userId), eq(srsReviews.sessionId, session.id)))
    .orderBy(asc(srsReviews.reviewedAt), asc(srsReviews.id));
  const newlyMatured = await maturedInSession(tx, userId, session.id);
  const [due] = await tx
    .select({ n: count() })
    .from(srsCards)
    .where(
      and(
        eq(srsCards.userId, userId),
        lte(srsCards.dueAt, args.completedAt),
        ne(srsCards.state, 'new'),
        ne(srsCards.state, 'suspended'),
      ),
    );

  return {
    ...dayState,
    session,
    ratings: reviews.map((r) => r.rating),
    answers: reviews,
    checkpoint:
      session.lessonId === null ? null : await loadCheckpoint(tx, userId, session.lessonId),
    itemsAnsweredCorrectly: new Set(
      reviews.filter((r) => r.rating > 1 && r.exerciseId !== null).map((r) => r.exerciseId),
    ).size,
    newlyMatured,
    dueReviews: due?.n ?? 0,
  };
}

/**
 * The checkpoint facts GQ25 needs, or null when the lesson is not a checkpoint.
 * Words only in v0.1: a repair lesson "covers" an item when it teaches the item's word.
 */
async function loadCheckpoint(
  tx: Tx,
  userId: string,
  lessonId: string,
): Promise<CheckpointState | null> {
  const [lesson] = await tx
    .select({ kind: lessons.kind, unitId: lessons.unitId })
    .from(lessons)
    .where(eq(lessons.id, lessonId));
  if (lesson?.kind !== 'checkpoint') return null;

  const items = await tx
    .select({ id: exercises.id, wordId: exercises.wordId })
    .from(exercises)
    .where(and(eq(exercises.lessonId, lessonId), eq(exercises.status, 'live')))
    .orderBy(asc(exercises.ordinal), asc(exercises.id));

  // GP rows reference the SESSION they were earned in, so "paid before" is a checkpoint
  // row on any session of this lesson. The current session has written nothing yet.
  const [paid] = await tx
    .select({ id: gpEvents.id })
    .from(gpEvents)
    .innerJoin(lessonSessions, eq(lessonSessions.id, gpEvents.refId))
    .where(
      and(
        eq(gpEvents.userId, userId),
        eq(gpEvents.source, 'checkpoint'),
        eq(gpEvents.refType, 'lesson_session'),
        eq(lessonSessions.lessonId, lessonId),
      ),
    )
    .limit(1);

  const taught = await tx
    .select({ lessonId: lessons.id, ordinal: lessons.ordinal, wordId: lessonWords.wordId })
    .from(lessons)
    .innerJoin(lessonWords, eq(lessonWords.lessonId, lessons.id))
    .where(
      and(
        eq(lessons.unitId, lesson.unitId),
        eq(lessons.kind, 'lesson'),
        eq(lessons.status, 'live'),
        eq(lessonWords.role, 'teaches'),
      ),
    );
  const byLesson = new Map<string, { ordinal: number; words: Set<string> }>();
  for (const t of taught) {
    const entry = byLesson.get(t.lessonId) ?? { ordinal: t.ordinal, words: new Set<string>() };
    entry.words.add(t.wordId);
    byLesson.set(t.lessonId, entry);
  }
  return {
    lessonId,
    itemIds: items.map((i) => i.id),
    paidBefore: paid !== undefined,
    candidates: [...byLesson].map(([id, e]) => ({
      lessonId: id,
      ordinal: e.ordinal,
      coversItemIds: items
        .filter((i) => i.wordId !== null && e.words.has(i.wordId))
        .map((i) => i.id),
    })),
  };
}

/** The learner's day so far, and everything a reward reads. */
export interface DayState {
  readonly day: CompletionState['day'];
  readonly streak: StreakRow;
  readonly onVacation: boolean;
  readonly tree: { readonly id: string; readonly gp: number };
  readonly pearls: number;
}

export interface DayArgs {
  readonly userId: string;
  readonly localDate: string;
  readonly newTreeSpecies: CompleteLessonArgs['newTreeSpecies'];
  readonly defaultGoalXp: number;
}

/**
 * The learner lock: their `streaks` row, `FOR UPDATE`. Every path that writes the
 * wallet, the tree or the day takes it first, so those writes serialise per learner —
 * a reward and a purchase computing a balance at once would otherwise each write their
 * own, and one would be lost. The row may not exist yet for a first reward.
 */
export async function lockLearner(tx: Tx, userId: string): Promise<typeof streaks.$inferSelect> {
  await tx.insert(streaks).values({ userId }).onConflictDoNothing();
  const streakRows = await tx
    .select()
    .from(streaks)
    .where(eq(streaks.userId, userId))
    .for('update');
  const s = streakRows[0];
  if (s === undefined) throw new Error('streaks row missing after upsert');
  return s;
}

/**
 * Takes the learner lock (`lockLearner`) and reads the day. Every
 * reward path calls this first in its transaction, so two rewards for one learner
 * serialise and the daily cap holds.
 */
export async function loadDay(tx: Tx, args: DayArgs): Promise<DayState> {
  const { userId, localDate } = args;
  const s = await lockLearner(tx, userId);

  const [daily] = await tx
    .select()
    .from(userXpDaily)
    .where(and(eq(userXpDaily.userId, userId), eq(userXpDaily.localDate, localDate)))
    .limit(1);
  const [profile] = await tx
    .select({ dailyGoalXp: userProfiles.dailyGoalXp })
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId))
    .limit(1);
  const [gpToday] = await tx
    .select({ total: sum(gpEvents.amount) })
    .from(gpEvents)
    .where(and(eq(gpEvents.userId, userId), eq(gpEvents.localDate, localDate)));
  const [frozen] = await tx
    .select({ n: count() })
    .from(streakEvents)
    .where(
      and(
        eq(streakEvents.userId, userId),
        eq(streakEvents.localDate, localDate),
        eq(streakEvents.kind, 'frozen'),
      ),
    );
  const [settings] = await tx
    .select({ vacationUntil: userSettings.vacationUntil })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  const tree = await activeTree(tx, userId, args.newTreeSpecies);

  const [wallet] = await tx
    .select({ pearls: wallets.pearls })
    .from(wallets)
    .where(eq(wallets.userId, userId))
    .limit(1);
  return {
    day: {
      xp: daily?.xp ?? 0,
      lessons: daily?.lessons ?? 0,
      reviews: daily?.reviews ?? 0,
      gpAwarded: Number(gpToday?.total ?? 0),
      goalXp: daily?.goalXp ?? profile?.dailyGoalXp ?? args.defaultGoalXp,
    },
    streak: {
      currentLength: s.currentLength,
      longestLength: s.longestLength,
      lastActiveDate: s.lastActiveDate,
      freezesHeld: s.freezesHeld,
      brokenAt: s.brokenAt,
      repairAvailableUntil: s.repairAvailableUntil,
      previousLengthForRepair: s.previousLengthForRepair,
      lastRepairAt: s.lastRepairAt,
      frozeToday: (frozen?.n ?? 0) > 0,
    },
    onVacation: settings?.vacationUntil != null && settings.vacationUntil >= localDate,
    tree,
    pearls: wallet?.pearls ?? 0,
  };
}

/**
 * The learner's growing tree. `03 §7.2`: the first one (Hijol) comes with the
 * account, so a learner with no tree at all gets it here, at 0 GP. Later trees are
 * planted by the learner's own tap (`03 §7`, GQ16), never here.
 */
async function activeTree(
  tx: Tx,
  userId: string,
  species: CompleteLessonArgs['newTreeSpecies'],
): Promise<{ id: string; gp: number }> {
  const [existing] = await tx
    .select({ id: trees.id, gp: trees.gp })
    .from(trees)
    .where(and(eq(trees.userId, userId), eq(trees.sealed, false)))
    .limit(1);
  if (existing !== undefined) return existing;

  const [anyTree] = await tx.select({ n: count() }).from(trees).where(eq(trees.userId, userId));
  if ((anyTree?.n ?? 0) > 0) {
    // Every tree sealed and none planted: only the planting flow can do that, and
    // it plants the next one in the same transaction. Loud, not papered over.
    throw new Error('learner has trees but no unsealed one');
  }

  const [planted] = await tx
    .insert(trees)
    .values({ userId, species, ordinal: 1 })
    .returning({ id: trees.id, gp: trees.gp });
  if (planted === undefined) throw new Error('trees insert returned no row');
  await tx
    .insert(userForests)
    .values({ userId, treeCount: 1, activeTreeId: planted.id })
    .onConflictDoUpdate({
      target: userForests.userId,
      set: { treeCount: 1, activeTreeId: planted.id, updatedAt: sql`now()` },
    });
  return planted;
}

/**
 * Word-sense cards that matured on one of this session's reviews, minus words already
 * in any of this learner's tree journals. `recordReview` sets `matured_at` to the
 * review's own timestamp and never moves it (I4), so "matured in this session" is
 * exactly `matured_at = reviewed_at` for one of its reviews. One word, one tree,
 * forever (`03 §7`).
 */
async function maturedInSession(tx: Tx, userId: string, sessionId: string): Promise<MaturedWord[]> {
  const rows = await tx
    .selectDistinct({
      wordId: wordSenses.wordId,
      senseId: wordSenses.id,
      cardId: srsCards.id,
      maturedAt: srsCards.maturedAt,
    })
    .from(srsReviews)
    .innerJoin(srsCards, eq(srsCards.id, srsReviews.cardId))
    .innerJoin(wordSenses, eq(wordSenses.id, srsCards.wordSenseId))
    .where(
      and(
        eq(srsReviews.userId, userId),
        eq(srsReviews.sessionId, sessionId),
        eq(srsCards.maturedAt, srsReviews.reviewedAt),
      ),
    )
    .orderBy(asc(srsCards.maturedAt), asc(srsCards.id));
  return newWordsOnly(tx, userId, rows);
}

/** Matured word-sense cards by id, minus words already in a journal (the review path). */
async function maturedWordsOf(
  tx: Tx,
  userId: string,
  cardIds: readonly string[],
): Promise<MaturedWord[]> {
  const rows = await tx
    .select({
      wordId: wordSenses.wordId,
      senseId: wordSenses.id,
      cardId: srsCards.id,
      maturedAt: srsCards.maturedAt,
    })
    .from(srsCards)
    .innerJoin(wordSenses, eq(wordSenses.id, srsCards.wordSenseId))
    .where(and(eq(srsCards.userId, userId), inArray(srsCards.id, [...cardIds])))
    .orderBy(asc(srsCards.id));
  return newWordsOnly(tx, userId, rows);
}

/** One word, one tree, forever (`03 §7`): drop words any of this learner's trees hold. */
async function newWordsOnly(
  tx: Tx,
  userId: string,
  rows: readonly { wordId: string; senseId: string; cardId: string; maturedAt: string | null }[],
): Promise<MaturedWord[]> {
  if (rows.length === 0) return [];

  const known = await tx
    .select({ wordId: treeWordJournal.wordId })
    .from(treeWordJournal)
    .innerJoin(trees, eq(trees.id, treeWordJournal.treeId))
    .where(
      and(
        eq(trees.userId, userId),
        inArray(
          treeWordJournal.wordId,
          rows.map((r) => r.wordId),
        ),
      ),
    );
  const seen = new Set(known.map((k) => k.wordId));
  const out: MaturedWord[] = [];
  for (const r of rows) {
    // Two directions of one word maturing in one session is still one word.
    if (seen.has(r.wordId) || r.maturedAt === null) continue;
    seen.add(r.wordId);
    out.push({ wordId: r.wordId, senseId: r.senseId, cardId: r.cardId, maturedAt: r.maturedAt });
  }
  return out;
}

/** Where a reward came from, and the day it lands on. */
export interface RewardContext {
  readonly userId: string;
  readonly localDate: string;
  readonly tzOffsetMinutes: number;
  /** The request's key. Each ledger row gets `<key>:<ledger>:<source>`. */
  readonly idempotencyKey: string;
  readonly at: string;
  readonly refType: 'lesson_session' | 'srs_review' | 'daily_chest';
  readonly refId: string;
  /** What this event adds to `user_xp_daily`'s counters. */
  readonly lessons: number;
  readonly reviews: number;
}

/** The parts of `CompletionWrites` every reward path shares. */
export type RewardWrites = Omit<CompletionWrites, 'maxCombo' | 'accuracy'>;

/**
 * Appends every reward ledger row and derives its rollup — shared by a lesson's
 * `complete` and a review's `grade`, so the two can never disagree on how a GP row
 * reaches a tree or a pearl reaches a wallet.
 */
export async function persistRewards(
  tx: Tx,
  ctx: RewardContext,
  state: Pick<DayState, 'tree' | 'pearls'> & { readonly newlyMatured: readonly MaturedWord[] },
  w: RewardWrites,
): Promise<void> {
  const { userId, localDate, tzOffsetMinutes, idempotencyKey: key } = ctx;
  const ref = { refType: ctx.refType, refId: ctx.refId };
  const args = { completedAt: ctx.at };

  // XP — ledger, then rollups.
  if (w.xpRows.length > 0) {
    await tx.insert(xpEvents).values(
      w.xpRows.map((r) => ({
        userId,
        amount: r.amount,
        source: r.source,
        ...ref,
        localDate,
        tzOffsetMinutes,
        idempotencyKey: `${key}:xp:${r.source}`,
      })),
    );
  }
  await tx
    .insert(userXpDaily)
    .values({
      userId,
      localDate,
      xp: w.xpTotal,
      goalXp: w.goalXp,
      goalMet: w.goalMet,
      lessons: ctx.lessons,
      reviews: ctx.reviews,
    })
    .onConflictDoUpdate({
      target: [userXpDaily.userId, userXpDaily.localDate],
      set: {
        xp: sql`${userXpDaily.xp} + ${w.xpTotal}`,
        lessons: sql`${userXpDaily.lessons} + ${ctx.lessons}`,
        reviews: sql`${userXpDaily.reviews} + ${ctx.reviews}`,
        // Once met, a day stays met (I4) — never flipped back by a later row.
        goalMet: sql`${userXpDaily.goalMet} OR ${w.goalMet}`,
      },
    });
  await tx
    .insert(userXpTotals)
    .values({ userId, totalXp: w.xpTotal, weekXp: w.xpTotal })
    .onConflictDoUpdate({
      target: userXpTotals.userId,
      set: {
        totalXp: sql`${userXpTotals.totalXp} + ${w.xpTotal}`,
        weekXp: sql`${userXpTotals.weekXp} + ${w.xpTotal}`,
        updatedAt: sql`now()`,
      },
    });

  // Streak — derived state, plus its event log.
  const st = w.streak;
  await tx
    .update(streaks)
    .set({
      currentLength: st.currentLength,
      longestLength: st.longestLength,
      lastActiveDate: st.lastActiveDate,
      freezesHeld: st.freezesHeld,
      freezesUsedTotal: sql`${streaks.freezesUsedTotal} + ${st.events.filter((e) => e.kind === 'frozen').length}`,
      brokenAt: st.brokenAt,
      repairAvailableUntil: st.repairAvailableUntil,
      previousLengthForRepair: st.previousLengthForRepair,
      updatedAt: sql`now()`,
    })
    .where(eq(streaks.userId, userId));
  if (st.events.length > 0) {
    await tx
      .insert(streakEvents)
      .values(
        st.events.map((e) => ({ userId, kind: e.kind, localDate, lengthAfter: st.currentLength })),
      );
  }

  // GP — ledger, then the tree it grows. `sum(gp_events) === trees.gp` (`11 §8.2`).
  const tree = state.tree;
  if (w.gpRows.length > 0) {
    await tx.insert(gpEvents).values(
      w.gpRows.map((r) => ({
        userId,
        treeId: tree.id,
        amount: r.amount,
        source: r.source,
        ...ref,
        localDate,
        cappedFrom: r.cappedFrom,
        idempotencyKey: `${key}:gp:${r.source}`,
      })),
    );
  }
  const added = state.newlyMatured.length;
  await tx
    .update(trees)
    .set({
      gp: sql`${trees.gp} + ${w.tree.gpAfter - tree.gp}`,
      stage: w.tree.stageAfter,
      wordCount: sql`${trees.wordCount} + ${added}`,
      ...(w.tree.gpAfter > tree.gp ? { lastGrowthAt: args.completedAt } : {}),
      ...(w.tree.completedNow ? { completedAt: args.completedAt } : {}),
    })
    .where(eq(trees.id, tree.id));
  if (w.tree.stagesReached.length > 0) {
    await tx.insert(treeStageEvents).values(
      w.tree.stagesReached.map((stage) => ({
        treeId: tree.id,
        stage,
        gpAtStage: w.tree.gpAfter,
        reachedAt: args.completedAt,
      })),
    );
  }
  if (added > 0) {
    await tx.insert(treeWordJournal).values(
      state.newlyMatured.map((m) => ({
        treeId: tree.id,
        wordId: m.wordId,
        senseId: m.senseId,
        srsCardId: m.cardId,
        maturedAt: m.maturedAt,
      })),
    );
    await tx
      .update(userForests)
      .set({
        totalMaturedWords: sql`${userForests.totalMaturedWords} + ${added}`,
        updatedAt: sql`now()`,
      })
      .where(eq(userForests.userId, userId));
  }

  // Pearls — ledger with a running balance, then the wallet.
  let balance = state.pearls;
  if (w.pearlRows.length > 0) {
    const rows = w.pearlRows.map((r) => {
      balance += r.amount;
      return {
        userId,
        delta: r.amount,
        balanceAfter: balance,
        reason: r.reason,
        ...ref,
        idempotencyKey: `${key}:pearls:${r.reason}`,
      };
    });
    await tx.insert(walletTransactions).values(rows);
    await tx
      .insert(wallets)
      .values({ userId, pearls: balance })
      .onConflictDoUpdate({
        target: wallets.userId,
        set: { pearls: balance, updatedAt: sql`now()` },
      });
  }
}

async function persist(
  tx: Tx,
  args: CompleteLessonArgs,
  state: CompletionState,
  w: CompletionWrites,
): Promise<void> {
  const { sessionId, userId } = args;
  await persistRewards(
    tx,
    {
      userId: args.userId,
      localDate: args.localDate,
      tzOffsetMinutes: args.tzOffsetMinutes,
      idempotencyKey: args.idempotencyKey,
      at: args.completedAt,
      refType: 'lesson_session',
      refId: sessionId,
      lessons: 1,
      reviews: 0,
    },
    state,
    w,
  );

  // The session's own record, and the learner's progress on the lesson.
  const gpAwarded = w.gpRows.reduce((s, r) => s + r.amount, 0);
  await tx
    .update(lessonSessions)
    .set({ xpAwarded: w.xpTotal, gpAwarded, maxCombo: w.maxCombo })
    .where(eq(lessonSessions.id, sessionId));
  if (state.session.lessonId !== null) {
    await tx
      .insert(lessonProgress)
      .values({
        userId,
        lessonId: state.session.lessonId,
        state: 'complete',
        timesCompleted: 1,
        bestAccuracy: w.accuracy,
        lastVersion: state.session.lessonVersion,
        firstCompletedAt: args.completedAt,
        lastCompletedAt: args.completedAt,
      })
      .onConflictDoUpdate({
        target: [lessonProgress.userId, lessonProgress.lessonId],
        set: {
          state: sql`CASE WHEN ${lessonProgress.state} = 'legendary' THEN ${lessonProgress.state} ELSE 'complete'::progress_state END`,
          timesCompleted: sql`${lessonProgress.timesCompleted} + 1`,
          bestAccuracy: sql`GREATEST(COALESCE(${lessonProgress.bestAccuracy}, 0), ${w.accuracy})`,
          lastVersion: state.session.lessonVersion,
          firstCompletedAt: sql`COALESCE(${lessonProgress.firstCompletedAt}, ${args.completedAt})`,
          lastCompletedAt: args.completedAt,
          updatedAt: sql`now()`,
        },
      });
  }
}

/**
 * The next lesson on the path: the first live lesson, in unit then lesson order,
 * that this learner has never completed. Null when they have done them all.
 */
export async function findNextLesson(tx: Database | Tx, userId: string): Promise<string | null> {
  const [row] = await tx
    .select({ id: lessons.id })
    .from(lessons)
    .innerJoin(units, eq(units.id, lessons.unitId))
    .leftJoin(
      lessonProgress,
      and(eq(lessonProgress.lessonId, lessons.id), eq(lessonProgress.userId, userId)),
    )
    .where(
      and(
        eq(lessons.status, 'live'),
        eq(units.status, 'live'),
        sql`COALESCE(${lessonProgress.timesCompleted}, 0) = 0`,
      ),
    )
    // Unit id breaks an ordinal tie so a unit's lessons stay together — the order
    // `loadPath` groups by, so the path's `current` is always this lesson (P60).
    .orderBy(asc(units.ordinal), asc(units.id), asc(lessons.ordinal), asc(lessons.id))
    .limit(1);
  return row?.id ?? null;
}

/** GP the learner holds per ledger source — for tests and support views. */
export async function learnerGpBySource(
  db: Database,
  userId: string,
): Promise<Record<string, number>> {
  const rows = await db
    .select({ source: gpEvents.source, total: sum(gpEvents.amount) })
    .from(gpEvents)
    .where(eq(gpEvents.userId, userId))
    .groupBy(gpEvents.source);
  return Object.fromEntries(rows.map((r) => [r.source, Number(r.total ?? 0)]));
}

export interface RewardTotals {
  readonly xpEvents: number;
  readonly xpTotal: number;
  readonly xpDaily: number;
  readonly gpEvents: number;
  readonly treeGp: number;
  readonly pearlTransactions: number;
  readonly walletPearls: number;
  readonly streakLength: number;
  readonly journalWords: number;
}

/**
 * Every ledger and the rollup derived from it, for one learner — so integration
 * tests can assert `sum(ledger) === rollup` (`11 §8.2`) without writing SQL in ring 4.
 */
export async function learnerRewardTotals(db: Database, userId: string): Promise<RewardTotals> {
  const [xp] = await db
    .select({ n: sum(xpEvents.amount) })
    .from(xpEvents)
    .where(eq(xpEvents.userId, userId));
  const [xpTotals] = await db
    .select({ n: userXpTotals.totalXp })
    .from(userXpTotals)
    .where(eq(userXpTotals.userId, userId));
  const [daily] = await db
    .select({ n: sum(userXpDaily.xp) })
    .from(userXpDaily)
    .where(eq(userXpDaily.userId, userId));
  const [gp] = await db
    .select({ n: sum(gpEvents.amount) })
    .from(gpEvents)
    .where(eq(gpEvents.userId, userId));
  const [treeGp] = await db
    .select({ n: sum(trees.gp) })
    .from(trees)
    .where(eq(trees.userId, userId));
  const [pearlTx] = await db
    .select({ n: sum(walletTransactions.delta) })
    .from(walletTransactions)
    .where(eq(walletTransactions.userId, userId));
  const [wallet] = await db
    .select({ n: wallets.pearls })
    .from(wallets)
    .where(eq(wallets.userId, userId));
  const [streak] = await db
    .select({ n: streaks.currentLength })
    .from(streaks)
    .where(eq(streaks.userId, userId));
  const [journal] = await db
    .select({ n: count() })
    .from(treeWordJournal)
    .innerJoin(trees, eq(trees.id, treeWordJournal.treeId))
    .where(eq(trees.userId, userId));
  return {
    xpEvents: Number(xp?.n ?? 0),
    xpTotal: Number(xpTotals?.n ?? 0),
    xpDaily: Number(daily?.n ?? 0),
    gpEvents: Number(gp?.n ?? 0),
    treeGp: Number(treeGp?.n ?? 0),
    pearlTransactions: Number(pearlTx?.n ?? 0),
    walletPearls: wallet?.n ?? 0,
    streakLength: streak?.n ?? 0,
    journalWords: journal?.n ?? 0,
  };
}

export interface GradeReviewArgs extends DayArgs {
  readonly cardId: string;
  readonly tzOffsetMinutes: number;
  readonly idempotencyKey: string;
  readonly review: Omit<ReviewToRecord, 'cardId' | 'userId'>;
  readonly after: CardAfter;
  /** `03 RV-2`: the Mistake Ledger write for this answer. */
  readonly mistake?: MistakeWrite;
  /** Called inside the transaction with the day and whether a word joined a journal. */
  readonly decide: (day: DayState, newlyMatured: MaturedWord | null) => RewardWrites;
}

export interface GradeReviewOutcome {
  readonly reviewId: string;
  readonly day: DayState;
  readonly newlyMatured: MaturedWord | null;
  readonly writes: RewardWrites;
}

/**
 * Grades one review — `POST /v1/review/cards/{id}/grade`. One transaction: take the
 * learner lock, append the review and derive the card (CLAUDE.md §5), then append
 * its rewards. `srs_reviews_idem` makes a replayed key fail at the review insert,
 * before anything is awarded a second time.
 */
export async function gradeReviewCard(
  db: Database,
  args: GradeReviewArgs,
): Promise<GradeReviewOutcome> {
  return db.transaction(async (tx) => {
    const day = await loadDay(tx, args);
    // A savepoint inside this transaction: `recordReview` opens its own.
    const { reviewId } = await recordReview(
      tx as unknown as Database,
      { ...args.review, cardId: args.cardId, userId: args.userId },
      args.after,
      args.mistake,
    );

    let newlyMatured: MaturedWord | null = null;
    if (args.after.maturedNow) {
      const [word] = await maturedWordsOf(tx, args.userId, [args.cardId]);
      newlyMatured = word ?? null;
    }

    const writes = args.decide(day, newlyMatured);
    await persistRewards(
      tx,
      {
        userId: args.userId,
        localDate: args.localDate,
        tzOffsetMinutes: args.tzOffsetMinutes,
        idempotencyKey: args.idempotencyKey,
        at: args.review.reviewedAt,
        refType: 'srs_review',
        refId: reviewId,
        lessons: 0,
        reviews: 1,
      },
      {
        tree: day.tree,
        pearls: day.pearls,
        newlyMatured: newlyMatured === null ? [] : [newlyMatured],
      },
      writes,
    );
    return { reviewId, day, newlyMatured, writes };
  });
}
