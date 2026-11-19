/**
 * Placement, v0.1 — ring 3. `20 §6.2`, `03 ON-4`, AQ19.
 *
 * A fixed form: the live `placement` exam's pool, in authoring order (`exercises.ordinal`,
 * then id). The attempt copies that order into `exam_attempt_items` when it starts, so a
 * form edited mid-test cannot reshuffle a learner's remaining items.
 */
import { and, asc, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import type { Database } from '../client.js';
import {
  examAttemptItems,
  examAttempts,
  examSectionPool,
  examSections,
  exams,
} from '../schema/assessment.js';
import { exercises } from '../schema/curriculum.js';
import { userProfiles } from '../schema/identity.js';

export interface PlacementFormItem {
  readonly exerciseId: string;
  readonly type: string;
}

/** The live placement form, or null when no placement exam is live. */
export async function findLivePlacementForm(
  db: Database,
  maxItems: number,
): Promise<{ examId: string; items: PlacementFormItem[] } | null> {
  const [exam] = await db
    .select({ id: exams.id })
    .from(exams)
    .where(and(eq(exams.kind, 'placement'), eq(exams.status, 'live')))
    .orderBy(asc(exams.slug))
    .limit(1);
  if (exam === undefined) return null;
  const items = await db
    .select({ exerciseId: exercises.id, type: exercises.type })
    .from(examSections)
    .innerJoin(examSectionPool, eq(examSectionPool.examSectionId, examSections.id))
    .innerJoin(exercises, eq(exercises.id, examSectionPool.exerciseId))
    .where(and(eq(examSections.examId, exam.id), eq(exercises.status, 'live')))
    .orderBy(asc(examSections.ordinal), asc(exercises.ordinal), asc(exercises.id))
    .limit(maxItems);
  return { examId: exam.id, items };
}

export interface PlacementAttemptRow {
  readonly id: string;
  readonly examId: string;
  readonly status: string;
  readonly expiresAt: string;
  readonly scoredAt: string | null;
}

const attemptCols = {
  id: examAttempts.id,
  examId: examAttempts.examId,
  status: examAttempts.status,
  expiresAt: examAttempts.expiresAt,
  scoredAt: examAttempts.scoredAt,
};

/** The learner's most recent SCORED placement, on any placement exam. */
export async function findLastScoredPlacement(
  db: Database,
  userId: string,
): Promise<PlacementAttemptRow | null> {
  const [row] = await db
    .select(attemptCols)
    .from(examAttempts)
    .innerJoin(exams, eq(exams.id, examAttempts.examId))
    .where(
      and(
        eq(examAttempts.userId, userId),
        eq(exams.kind, 'placement'),
        isNotNull(examAttempts.scoredAt),
      ),
    )
    .orderBy(desc(examAttempts.scoredAt))
    .limit(1);
  return row ?? null;
}

/** The learner's unfinished attempt at this exam (at most one — `exam_attempts_one_active`). */
export async function findActivePlacement(
  db: Database,
  userId: string,
  examId: string,
): Promise<PlacementAttemptRow | null> {
  const [row] = await db
    .select(attemptCols)
    .from(examAttempts)
    .where(
      and(
        eq(examAttempts.userId, userId),
        eq(examAttempts.examId, examId),
        eq(examAttempts.status, 'in_progress'),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** Closes an unfinished attempt that ran past `expires_at`. */
export async function expirePlacement(db: Database, attemptId: string): Promise<void> {
  await db
    .update(examAttempts)
    .set({ status: 'expired' })
    .where(and(eq(examAttempts.id, attemptId), eq(examAttempts.status, 'in_progress')));
}

/**
 * Starts an attempt with its form frozen into `exam_attempt_items`. Two racing starts
 * meet on `exam_attempts_one_active`; the loser gets the winner's attempt.
 */
export async function createPlacementAttempt(
  db: Database,
  a: {
    readonly userId: string;
    readonly examId: string;
    readonly exerciseIds: readonly string[];
    readonly expiresAt: string;
  },
): Promise<PlacementAttemptRow> {
  const created = await db.transaction(async (tx) => {
    const [attempt] = await tx
      .insert(examAttempts)
      .values({ userId: a.userId, examId: a.examId, formSeed: 0, expiresAt: a.expiresAt })
      .onConflictDoNothing()
      .returning(attemptCols);
    if (attempt === undefined) return null;
    await tx.insert(examAttemptItems).values(
      a.exerciseIds.map((exerciseId, i) => ({
        attemptId: attempt.id,
        exerciseId,
        ordinal: i + 1,
      })),
    );
    return attempt;
  });
  if (created !== null) return created;
  const existing = await findActivePlacement(db, a.userId, a.examId);
  if (existing === null) throw new Error('placement attempt vanished after a start race');
  return existing;
}

export interface PlacementItemRow {
  readonly ordinal: number;
  readonly exerciseId: string;
  readonly type: string;
  readonly payload: unknown;
  readonly answerKey: unknown;
  readonly irtDifficulty: number | null;
  readonly irtDiscrimination: number | null;
  readonly medianElapsedMs: number | null;
  readonly correct: boolean | null;
  readonly answeredAt: string | null;
}

/** One learner's attempt with its items in form order, or null when it is not theirs. */
export async function loadPlacementAttempt(
  db: Database,
  userId: string,
  attemptId: string,
): Promise<{ attempt: PlacementAttemptRow; items: PlacementItemRow[] } | null> {
  const [attempt] = await db
    .select(attemptCols)
    .from(examAttempts)
    .innerJoin(exams, eq(exams.id, examAttempts.examId))
    .where(
      and(
        eq(examAttempts.id, attemptId),
        eq(examAttempts.userId, userId),
        eq(exams.kind, 'placement'),
      ),
    );
  if (attempt === undefined) return null;
  const items = await db
    .select({
      ordinal: examAttemptItems.ordinal,
      exerciseId: exercises.id,
      type: exercises.type,
      payload: exercises.payload,
      answerKey: exercises.answerKey,
      irtDifficulty: exercises.irtDifficulty,
      irtDiscrimination: exercises.irtDiscrimination,
      medianElapsedMs: exercises.medianElapsedMs,
      correct: examAttemptItems.correct,
      answeredAt: examAttemptItems.answeredAt,
    })
    .from(examAttemptItems)
    .innerJoin(exercises, eq(exercises.id, examAttemptItems.exerciseId))
    .where(eq(examAttemptItems.attemptId, attemptId))
    .orderBy(asc(examAttemptItems.ordinal));
  return { attempt, items };
}

/**
 * Records one answer, once. False when that item was already answered — a replay or a
 * racing duplicate — so the caller does not count it twice.
 */
export async function recordPlacementAnswer(
  db: Database,
  r: {
    readonly attemptId: string;
    readonly ordinal: number;
    readonly answer: unknown;
    readonly correct: boolean;
    readonly elapsedMs: number;
    readonly at: string;
  },
): Promise<boolean> {
  const rows = await db
    .update(examAttemptItems)
    .set({
      answer: r.answer,
      correct: r.correct,
      score: r.correct ? 1 : 0,
      elapsedMs: r.elapsedMs,
      answeredAt: r.at,
    })
    .where(
      and(
        eq(examAttemptItems.attemptId, r.attemptId),
        eq(examAttemptItems.ordinal, r.ordinal),
        isNull(examAttemptItems.answeredAt),
      ),
    )
    .returning({ ordinal: examAttemptItems.ordinal });
  return rows.length === 1;
}

/**
 * Scores the attempt and sets the learner's level in one transaction. Only an
 * `in_progress` attempt transitions, so two racing final answers score it once.
 */
export async function finishPlacement(
  db: Database,
  f: {
    readonly userId: string;
    readonly attemptId: string;
    readonly at: string;
    readonly score: number;
    readonly maxScore: number;
    readonly theta: number;
    readonly level: {
      readonly band: 'beginner' | 'medium' | 'advanced';
      readonly subLevel: number;
      readonly theta: number;
    };
  },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const done = await tx
      .update(examAttempts)
      .set({
        status: 'scored',
        submittedAt: f.at,
        scoredAt: f.at,
        rawScore: f.score,
        maxScore: f.maxScore,
        percent: f.maxScore === 0 ? 0 : (f.score / f.maxScore) * 100,
        thetaEstimate: f.theta,
      })
      .where(and(eq(examAttempts.id, f.attemptId), eq(examAttempts.status, 'in_progress')))
      .returning({ id: examAttempts.id });
    if (done.length === 0) return false;
    await tx
      .update(userProfiles)
      .set({ band: f.level.band, subLevel: f.level.subLevel, thetaOverall: f.level.theta })
      .where(eq(userProfiles.userId, f.userId));
    return true;
  });
}

/** The learner's current level, for `levelAfterPlacement`. */
export async function findLearnerLevel(
  db: Database,
  userId: string,
): Promise<{ band: 'beginner' | 'medium' | 'advanced'; subLevel: number; theta: number } | null> {
  const [row] = await db
    .select({
      band: userProfiles.band,
      subLevel: userProfiles.subLevel,
      theta: userProfiles.thetaOverall,
    })
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId));
  return row ?? null;
}
