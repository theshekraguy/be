/**
 * Lesson-session queries — ring 3 (CLAUDE.md §3.3: "SELECT … FROM srs_cards" lives
 * in `packages/db`, not in a service).
 *
 * Nothing here decides anything. Scheduling, grading and rating all come from
 * `packages/learning-engine`; these functions load state and persist what the engine
 * returned, in the order `CLAUDE.md §5` requires — **append the review, then derive
 * the card**.
 */
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { exercises, lessonVersions, lessons, units } from '../schema/curriculum.js';
import { answerLengthColumn } from './gapLength.js';
import { heartsState } from '../schema/gamification.js';
import { lessonSessions, srsCards, srsReviews } from '../schema/learning.js';
import { writeMistake, type MistakeWrite } from './mistakes.js';

export interface LessonRow {
  readonly id: string;
  readonly unitId: string;
  readonly slug: string;
  readonly currentVersion: number;
  readonly heartsEnabled: boolean;
  /** `lessons.new_item_ratio`. The queue formula reads it; the column default is 0.7. */
  readonly newItemRatio: number;
  readonly cefr: string;
}

/** A live lesson, with the CEFR level that lives on its unit. */
export async function findLiveLesson(db: Database, lessonId: string): Promise<LessonRow | null> {
  const rows = await db
    .select({
      id: lessons.id,
      unitId: lessons.unitId,
      slug: lessons.slug,
      currentVersion: lessons.currentVersion,
      heartsEnabled: lessons.heartsEnabled,
      newItemRatio: lessons.newItemRatio,
      cefr: units.cefr,
    })
    .from(lessons)
    .innerJoin(units, eq(units.id, lessons.unitId))
    .where(and(eq(lessons.id, lessonId), eq(lessons.status, 'live')))
    .limit(1);
  return rows[0] ?? null;
}

export interface ExerciseRow {
  readonly id: string;
  readonly type: string;
  readonly ordinal: number | null;
  readonly payload: unknown;
  readonly answerKey: unknown;
  /** Characters in a single-string answer, for sizing a typed gap (P112). Not the answer. */
  readonly answerLength: number | null;
  readonly skillId: string | null;
  readonly wordId: string | null;
  readonly senseId: string | null;
  readonly irtDifficulty: number | null;
  readonly irtDiscrimination: number | null;
  readonly medianElapsedMs: number | null;
}

/**
 * The lesson's live items in teaching order (`02 §5.1` — a fixed sequence, not a
 * shuffle), excluding exam-only items.
 */
export async function listLessonExercises(db: Database, lessonId: string): Promise<ExerciseRow[]> {
  return db
    .select({
      id: exercises.id,
      type: exercises.type,
      ordinal: exercises.ordinal,
      payload: exercises.payload,
      answerKey: exercises.answerKey,
      answerLength: answerLengthColumn,
      skillId: exercises.skillId,
      wordId: exercises.wordId,
      senseId: exercises.senseId,
      irtDifficulty: exercises.irtDifficulty,
      irtDiscrimination: exercises.irtDiscrimination,
      medianElapsedMs: exercises.medianElapsedMs,
    })
    .from(exercises)
    .where(
      and(
        eq(exercises.lessonId, lessonId),
        eq(exercises.status, 'live'),
        eq(exercises.isExamOnly, false),
      ),
    )
    .orderBy(asc(exercises.ordinal));
}

/**
 * Exercises by id, including ones that belong to another lesson.
 *
 * A session queue mixes the lesson's items with due-card exercises (`07 §5.2`).
 * An empty id list is not a query — `IN ()` is a syntax error, and it would mean
 * every exercise.
 */
export async function listExercisesByIds(
  db: Database,
  ids: readonly string[],
): Promise<ExerciseRow[]> {
  const list = [...ids];
  if (list.length === 0) return [];
  return db
    .select({
      id: exercises.id,
      type: exercises.type,
      ordinal: exercises.ordinal,
      payload: exercises.payload,
      answerKey: exercises.answerKey,
      answerLength: answerLengthColumn,
      skillId: exercises.skillId,
      wordId: exercises.wordId,
      senseId: exercises.senseId,
      irtDifficulty: exercises.irtDifficulty,
      irtDiscrimination: exercises.irtDiscrimination,
      medianElapsedMs: exercises.medianElapsedMs,
    })
    .from(exercises)
    .where(inArray(exercises.id, list));
}

export interface NewSession {
  readonly userId: string;
  readonly lessonId: string;
  readonly lessonVersion: number;
  readonly mode: 'normal' | 'practice' | 'legendary' | 'lab' | 'review' | 'journey';
  readonly itemCount: number;
  readonly srsInjected: number;
  /** Exercise ids in queue order. Omitted leaves the column null (sessions from before 0009). */
  readonly itemIds?: readonly string[];
  readonly startedAt: string;
  readonly clientTzOffsetMinutes: number;
  /** `05 §4.3`: the request's key. A second insert under it returns nothing. */
  readonly idempotencyKey?: string;
}

export interface SessionRow {
  readonly id: string;
  readonly userId: string;
  readonly lessonId: string | null;
  readonly mode: string;
  readonly startedAt: string;
  readonly completedAt: string | null;
  readonly abandonedAt: string | null;
  readonly heartsLost: number;
  readonly correctCount: number;
  readonly itemCount: number;
  readonly srsInjected: number;
  /** Null on a session created before `0009`. Those are judged by the lesson's exercises. */
  readonly itemIds: readonly string[] | null;
}

export async function createLessonSession(db: Database, s: NewSession): Promise<SessionRow> {
  const rows = await db
    .insert(lessonSessions)
    .values({
      userId: s.userId,
      lessonId: s.lessonId,
      lessonVersion: s.lessonVersion,
      mode: s.mode,
      itemCount: s.itemCount,
      srsInjected: s.srsInjected,
      ...(s.itemIds !== undefined ? { itemIds: [...s.itemIds] } : {}),
      startedAt: s.startedAt,
      clientTzOffsetMinutes: s.clientTzOffsetMinutes,
      ...(s.idempotencyKey !== undefined ? { idempotencyKey: s.idempotencyKey } : {}),
    })
    // `lesson_sessions_idem` (user_id, idempotency_key): a racing retry inserts nothing.
    .onConflictDoNothing()
    .returning();
  const row = rows[0];
  if (row === undefined) {
    if (s.idempotencyKey !== undefined) {
      const existing = await findSessionByIdempotencyKey(db, s.userId, s.idempotencyKey);
      if (existing !== null) return existing;
    }
    throw new Error('lesson_sessions insert returned no row');
  }
  return row as SessionRow;
}

/**
 * A session the device started offline, under the id the device chose (T-032c), so
 * the answers it queued after it can name it. Idempotent by that id: a second insert
 * returns this learner's existing row. Null when the id is another learner's — a
 * collision, or a forged id; never theirs to reuse.
 */
export async function insertOfflineSession(
  db: Database,
  s: NewSession & { readonly id: string },
): Promise<SessionRow | null> {
  await db
    .insert(lessonSessions)
    .values({
      id: s.id,
      userId: s.userId,
      lessonId: s.lessonId,
      lessonVersion: s.lessonVersion,
      mode: s.mode,
      itemCount: s.itemCount,
      srsInjected: s.srsInjected,
      ...(s.itemIds !== undefined ? { itemIds: [...s.itemIds] } : {}),
      startedAt: s.startedAt,
      clientTzOffsetMinutes: s.clientTzOffsetMinutes,
      ...(s.idempotencyKey !== undefined ? { idempotencyKey: s.idempotencyKey } : {}),
    })
    .onConflictDoNothing();
  const [row] = await db
    .select()
    .from(lessonSessions)
    .where(and(eq(lessonSessions.id, s.id), eq(lessonSessions.userId, s.userId)))
    .limit(1);
  return (row as SessionRow | undefined) ?? null;
}

/** A published version of a lesson: its number and frozen snapshot (`06` lesson_versions). */
export async function findLessonVersion(
  db: Database,
  lessonId: string,
  lessonVersionId: string,
): Promise<{ readonly version: number; readonly payload: unknown } | null> {
  const [row] = await db
    .select({ version: lessonVersions.version, payload: lessonVersions.payload })
    .from(lessonVersions)
    .where(and(eq(lessonVersions.id, lessonVersionId), eq(lessonVersions.lessonId, lessonId)))
    .limit(1);
  return row ?? null;
}

/** The session a learner already created under this key, if any (`05 §4.3`). */
export async function findSessionByIdempotencyKey(
  db: Database,
  userId: string,
  key: string,
): Promise<SessionRow | null> {
  const rows = await db
    .select()
    .from(lessonSessions)
    .where(and(eq(lessonSessions.userId, userId), eq(lessonSessions.idempotencyKey, key)))
    .limit(1);
  return (rows[0] as SessionRow | undefined) ?? null;
}

/**
 * This learner's card for each word sense, so a replayed `create` can report the
 * `srsCardId` of a review item it did not store. Recognition cards first (`07 §2.3`).
 */
export async function findCardIdsForSenses(
  db: Database,
  userId: string,
  senseIds: readonly string[],
): Promise<Map<string, string>> {
  const list = [...new Set(senseIds)];
  if (list.length === 0) return new Map();
  const rows = await db
    .select({ id: srsCards.id, senseId: srsCards.wordSenseId, direction: srsCards.direction })
    .from(srsCards)
    .where(and(eq(srsCards.userId, userId), inArray(srsCards.wordSenseId, list)))
    .orderBy(asc(srsCards.id));
  const out = new Map<string, string>();
  for (const r of rows) {
    if (r.senseId === null) continue;
    if (!out.has(r.senseId) || r.direction === 'recognition') out.set(r.senseId, r.id);
  }
  return out;
}

/** An open session belonging to this learner. Returns null for anyone else's. */
export async function findOpenSession(
  db: Database,
  sessionId: string,
  userId: string,
): Promise<SessionRow | null> {
  const rows = await db
    .select()
    .from(lessonSessions)
    .where(
      and(
        eq(lessonSessions.id, sessionId),
        eq(lessonSessions.userId, userId),
        isNull(lessonSessions.completedAt),
        isNull(lessonSessions.abandonedAt),
      ),
    )
    .limit(1);
  return (rows[0] as SessionRow | undefined) ?? null;
}

export interface CardRow {
  readonly id: string;
  readonly state: 'new' | 'learning' | 'review' | 'relearning' | 'suspended';
  readonly stability: number | null;
  readonly difficulty: number | null;
  readonly dueAt: string | null;
  readonly lastReviewAt: string | null;
  readonly reps: number;
  readonly lapses: number;
  readonly elapsedDays: number | null;
  readonly scheduledDays: number | null;
  /** FSRS-6 learning-step index (`0004`, DBQ4). Lose it and a card never graduates. */
  readonly learningSteps: number;
  readonly maturedAt: string | null;
}

export interface CardTarget {
  readonly userId: string;
  readonly targetType: string;
  readonly wordSenseId: string | null;
  readonly skillId: string | null;
  readonly direction: string;
}

/**
 * The learner's card for this target, created on first sight.
 *
 * I3 — one memory engine: every outcome anywhere writes to this store, so the card
 * is found or created here rather than being implied by a feature's own table.
 * `onConflictDoNothing` plus a re-select rather than `onConflictDoUpdate`: two
 * answers racing must not overwrite each other's scheduling, and the loser needs the
 * winner's row, not its own.
 */
export async function findOrCreateCard(db: Database, t: CardTarget, now: string): Promise<CardRow> {
  const match = and(
    eq(srsCards.userId, t.userId),
    eq(srsCards.targetType, t.targetType),
    eq(srsCards.direction, t.direction),
    t.wordSenseId === null ? isNull(srsCards.wordSenseId) : eq(srsCards.wordSenseId, t.wordSenseId),
    t.skillId === null ? isNull(srsCards.skillId) : eq(srsCards.skillId, t.skillId),
  );

  const existing = await db.select().from(srsCards).where(match).limit(1);
  if (existing[0] !== undefined) return existing[0] as CardRow;

  await db
    .insert(srsCards)
    .values({
      userId: t.userId,
      targetType: t.targetType,
      wordSenseId: t.wordSenseId,
      skillId: t.skillId,
      direction: t.direction,
      state: 'new',
      introducedAt: now,
    })
    .onConflictDoNothing();

  const created = await db.select().from(srsCards).where(match).limit(1);
  const row = created[0];
  if (row === undefined) throw new Error('srs_cards insert returned no row');
  return row as CardRow;
}

export interface ReviewToRecord {
  readonly cardId: string;
  readonly userId: string;
  readonly rating: number;
  readonly stateBefore: 'new' | 'learning' | 'review' | 'relearning' | 'suspended';
  readonly stabilityBefore: number | null;
  readonly difficultyBefore: number | null;
  readonly stabilityAfter: number;
  readonly difficultyAfter: number;
  readonly elapsedDays: number;
  readonly scheduledDays: number;
  readonly dueAfter: string;
  readonly elapsedMs: number;
  readonly exerciseId: string;
  /** Null for a review outside a lesson session (`POST /v1/review/cards/{id}/grade`). */
  readonly sessionId: string | null;
  readonly reviewedAt: string;
  readonly idempotencyKey: string | null;
}

export interface CardAfter {
  readonly state: 'new' | 'learning' | 'review' | 'relearning' | 'suspended';
  readonly stability: number;
  readonly difficulty: number;
  readonly dueAt: string;
  readonly lastReviewAt: string;
  readonly reps: number;
  readonly lapses: number;
  readonly elapsedDays: number;
  readonly scheduledDays: number;
  readonly learningSteps: number;
  readonly maturedNow: boolean;
}

/**
 * Appends the review, then derives the card — in that order, in one transaction
 * (CLAUDE.md §5). A card written without its review is unreproducible and breaks
 * offline reconciliation.
 *
 * `srs_reviews` is append-only and enforced by a trigger
 * (`0002_append_only_enforcement.sql`), so this inserts and never updates.
 */
export async function recordReview(
  db: Database,
  review: ReviewToRecord,
  after: CardAfter,
  /** `03 RV-2`: the ledger moves in the same transaction as the review it came from. */
  mistake?: MistakeWrite,
): Promise<{ reviewId: string }> {
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(srsReviews)
      .values({
        cardId: review.cardId,
        userId: review.userId,
        rating: review.rating,
        stateBefore: review.stateBefore,
        stabilityBefore: review.stabilityBefore,
        difficultyBefore: review.difficultyBefore,
        stabilityAfter: review.stabilityAfter,
        difficultyAfter: review.difficultyAfter,
        elapsedDays: review.elapsedDays,
        scheduledDays: review.scheduledDays,
        dueAfter: review.dueAfter,
        elapsedMs: review.elapsedMs,
        exerciseId: review.exerciseId,
        sessionId: review.sessionId,
        reviewedAt: review.reviewedAt,
        idempotencyKey: review.idempotencyKey,
      })
      .returning({ id: srsReviews.id });

    const reviewId = inserted[0]?.id;
    if (reviewId === undefined) throw new Error('srs_reviews insert returned no row');

    await tx
      .update(srsCards)
      .set({
        state: after.state,
        stability: after.stability,
        difficulty: after.difficulty,
        dueAt: after.dueAt,
        lastReviewAt: after.lastReviewAt,
        reps: after.reps,
        lapses: after.lapses,
        elapsedDays: after.elapsedDays,
        scheduledDays: after.scheduledDays,
        learningSteps: after.learningSteps,
        // I4: `matured_at` is set once and never cleared. `COALESCE` keeps the first
        // maturity date even if a later review returns the card to relearning.
        ...(after.maturedNow
          ? { maturedAt: sql`COALESCE(${srsCards.maturedAt}, ${after.lastReviewAt})` }
          : {}),
        updatedAt: after.lastReviewAt,
      })
      .where(eq(srsCards.id, review.cardId));

    if (mistake !== undefined)
      await writeMistake(tx as unknown as Database, review.userId, mistake);

    return { reviewId };
  });
}

/**
 * Ratings recorded for this session, oldest first.
 *
 * The combo (`07 §9.1`) is the run still open at the end of this list. The same
 * order is what `complete` tallies, so an answer and the lesson that contains it
 * agree on which attempt came first.
 */
export async function listSessionRatings(
  db: Database,
  userId: string,
  sessionId: string,
): Promise<readonly { readonly rating: number }[]> {
  return db
    .select({ rating: srsReviews.rating })
    .from(srsReviews)
    .where(and(eq(srsReviews.userId, userId), eq(srsReviews.sessionId, sessionId)))
    .orderBy(asc(srsReviews.reviewedAt), asc(srsReviews.id));
}

export interface HeartsRow {
  readonly hearts: number;
  readonly lastRefillAt: string;
  readonly unlimitedUntil: string | null;
}

/**
 * The learner's hearts row, created the first time anything needs it.
 *
 * The table default is 5 (`02 §5.4`). `lastRefillAt` is the caller's clock, not
 * the database's, so a refill computed by the engine starts from the same instant
 * the row was born. A row that already exists is left alone — a second call must
 * not hand the learner a fresh set of hearts.
 */
export async function ensureHeartsState(
  db: Database,
  userId: string,
  now: string,
): Promise<HeartsRow> {
  await db.insert(heartsState).values({ userId, lastRefillAt: now }).onConflictDoNothing();
  const rows = await db
    .select({
      hearts: heartsState.hearts,
      lastRefillAt: heartsState.lastRefillAt,
      unlimitedUntil: heartsState.unlimitedUntil,
    })
    .from(heartsState)
    .where(eq(heartsState.userId, userId))
    .limit(1);
  const row = rows[0];
  if (row === undefined) throw new Error('hearts_state insert returned no row');
  return row;
}

/** Persists what `spendHeart` decided. Hearts are mutable; the review ledger is not. */
export async function saveHeartsState(
  db: Database,
  userId: string,
  state: HeartsRow,
): Promise<void> {
  await db
    .update(heartsState)
    .set({
      hearts: state.hearts,
      lastRefillAt: state.lastRefillAt,
      unlimitedUntil: state.unlimitedUntil,
      updatedAt: state.lastRefillAt,
    })
    .where(eq(heartsState.userId, userId));
}

/** Session counters. `heartsLost` and `correctCount` only ever go up. */
export async function bumpSessionCounters(
  db: Database,
  sessionId: string,
  delta: { readonly correct: number; readonly heartsLost: number },
): Promise<void> {
  await db
    .update(lessonSessions)
    .set({
      correctCount: sql`${lessonSessions.correctCount} + ${delta.correct}`,
      heartsLost: sql`${lessonSessions.heartsLost} + ${delta.heartsLost}`,
    })
    .where(eq(lessonSessions.id, sessionId));
}

/**
 * A learner's cards and reviews. Used by integration tests, which may not import an
 * ORM themselves — ring 4 does not write SQL (CLAUDE.md §3.3), and a test that
 * reaches past the boundary stops testing the boundary.
 */
export async function learnerCards(db: Database, userId: string): Promise<CardRow[]> {
  const rows = await db.select().from(srsCards).where(eq(srsCards.userId, userId));
  return rows as CardRow[];
}

export interface ReviewRow {
  readonly id: string;
  readonly cardId: string;
  readonly rating: number;
  readonly stateBefore: string;
  readonly scheduledDays: number | null;
  readonly exerciseId: string | null;
  readonly sessionId: string | null;
}

export async function learnerReviews(db: Database, userId: string): Promise<ReviewRow[]> {
  const rows = await db
    .select({
      id: srsReviews.id,
      cardId: srsReviews.cardId,
      rating: srsReviews.rating,
      stateBefore: srsReviews.stateBefore,
      scheduledDays: srsReviews.scheduledDays,
      exerciseId: srsReviews.exerciseId,
      sessionId: srsReviews.sessionId,
    })
    .from(srsReviews)
    .where(eq(srsReviews.userId, userId));
  return rows as ReviewRow[];
}

/** The word sense a card points at, so a test can assert I3 without an ORM. */
export async function cardTargets(
  db: Database,
  userId: string,
): Promise<{ readonly wordSenseId: string | null; readonly skillId: string | null }[]> {
  return db
    .select({ wordSenseId: srsCards.wordSenseId, skillId: srsCards.skillId })
    .from(srsCards)
    .where(eq(srsCards.userId, userId));
}
