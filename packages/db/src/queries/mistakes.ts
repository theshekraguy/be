/**
 * The Mistake Ledger — ring 3. `03 RV-2`, `06 §7.3`.
 *
 * The write runs inside the transaction that appends the review (`recordReview`), so a
 * replayed answer — which fails at the review's idempotency key — can never count a
 * miss or a correct twice. The rule itself is the engine's (`mistakeStep`), passed in
 * as `decide`. The reads serve the ledger list and the retry quiz; they decide nothing.
 */
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { exercises } from '../schema/curriculum.js';
import { answerLengthColumn } from './gapLength.js';
import { mistakes, srsCards } from '../schema/learning.js';

/** `timestamptz` comes back as Postgres text; the contract is ISO 8601. */
const iso = (v: string): string => new Date(v).toISOString();

/** The ledger row as the engine's rule reads it. */
export interface MistakeRowState {
  readonly consecutiveCorrects: number;
  readonly lastEventOn: string | null;
  readonly resolved: boolean;
}

export type MistakeDecision =
  | { readonly kind: 'none' }
  | { readonly kind: 'record' }
  | { readonly kind: 'credit'; readonly consecutiveCorrects: number; readonly resolve: boolean };

export interface MistakeWrite {
  readonly exerciseId: string;
  readonly skillId: string | null;
  readonly wordId: string | null;
  readonly givenAnswer: unknown;
  readonly correctAnswer: unknown;
  /** The learner-local day of this answer, from its recorded tz offset (CLAUDE.md §5). */
  readonly localDate: string;
  readonly at: string;
  readonly decide: (prev: MistakeRowState | null) => MistakeDecision;
}

export async function writeMistake(tx: Database, userId: string, m: MistakeWrite): Promise<void> {
  const [row] = await tx
    .select({
      consecutiveCorrects: mistakes.consecutiveCorrects,
      lastEventOn: mistakes.lastEventOn,
      resolvedAt: mistakes.resolvedAt,
    })
    .from(mistakes)
    .where(and(eq(mistakes.userId, userId), eq(mistakes.exerciseId, m.exerciseId)))
    .for('update');

  const decision = m.decide(
    row === undefined
      ? null
      : {
          consecutiveCorrects: row.consecutiveCorrects,
          lastEventOn: row.lastEventOn,
          resolved: row.resolvedAt !== null,
        },
  );

  if (decision.kind === 'record') {
    await tx
      .insert(mistakes)
      .values({
        userId,
        exerciseId: m.exerciseId,
        skillId: m.skillId,
        wordId: m.wordId,
        givenAnswer: m.givenAnswer,
        correctAnswer: m.correctAnswer,
        firstAt: m.at,
        lastAt: m.at,
        lastEventOn: m.localDate,
      })
      .onConflictDoUpdate({
        target: [mistakes.userId, mistakes.exerciseId],
        set: {
          occurrences: sql`${mistakes.occurrences} + 1`,
          consecutiveCorrects: 0,
          givenAnswer: m.givenAnswer,
          correctAnswer: m.correctAnswer,
          lastAt: m.at,
          lastEventOn: m.localDate,
          // A resolved item missed again goes back into the ledger.
          resolvedAt: null,
        },
      });
    return;
  }

  if (decision.kind === 'credit') {
    await tx
      .update(mistakes)
      .set({
        consecutiveCorrects: decision.consecutiveCorrects,
        lastEventOn: m.localDate,
        ...(decision.resolve ? { resolvedAt: m.at } : {}),
      })
      .where(and(eq(mistakes.userId, userId), eq(mistakes.exerciseId, m.exerciseId)));
  }
}

export interface MistakeRow {
  readonly exerciseId: string;
  readonly givenAnswer: unknown;
  readonly correctAnswer: unknown;
  readonly occurrences: number;
  readonly consecutiveCorrects: number;
  readonly lastEventOn: string | null;
  readonly resolvedAt: string | null;
}

/** Every ledger row of a learner, open or resolved. */
export async function learnerMistakes(db: Database, userId: string): Promise<MistakeRow[]> {
  return db
    .select({
      exerciseId: mistakes.exerciseId,
      givenAnswer: mistakes.givenAnswer,
      correctAnswer: mistakes.correctAnswer,
      occurrences: mistakes.occurrences,
      consecutiveCorrects: mistakes.consecutiveCorrects,
      lastEventOn: mistakes.lastEventOn,
      resolvedAt: mistakes.resolvedAt,
    })
    .from(mistakes)
    .where(eq(mistakes.userId, userId));
}

export interface OpenMistakeRow {
  readonly id: string;
  readonly exerciseId: string;
  readonly errorPatternId: string | null;
  readonly givenAnswer: unknown;
  readonly correctAnswer: unknown;
  readonly consecutiveCorrects: number;
  readonly lastAt: string;
  readonly resolvedAt: string | null;
  readonly payload: unknown;
}

/**
 * One page of a learner's open mistakes, newest first.
 *
 * Keyset on `(last_at DESC, id DESC)` — the order `mistakes_open_idx` supports
 * (`06 §7.3`). Never offset (`05 §4.3`). Resolved rows are not in the index and
 * not in the page.
 */
export async function listOpenMistakes(
  db: Database,
  args: {
    readonly userId: string;
    readonly limit: number;
    readonly after: { readonly lastAt: string; readonly id: string } | null;
  },
): Promise<OpenMistakeRow[]> {
  const rows = await db
    .select({
      id: mistakes.id,
      exerciseId: mistakes.exerciseId,
      errorPatternId: mistakes.errorPatternId,
      givenAnswer: mistakes.givenAnswer,
      correctAnswer: mistakes.correctAnswer,
      consecutiveCorrects: mistakes.consecutiveCorrects,
      lastAt: mistakes.lastAt,
      resolvedAt: mistakes.resolvedAt,
      payload: exercises.payload,
    })
    .from(mistakes)
    .innerJoin(exercises, eq(exercises.id, mistakes.exerciseId))
    .where(
      and(
        eq(mistakes.userId, args.userId),
        isNull(mistakes.resolvedAt),
        args.after === null
          ? sql`true`
          : or(
              lt(mistakes.lastAt, args.after.lastAt),
              and(eq(mistakes.lastAt, args.after.lastAt), lt(mistakes.id, args.after.id)),
            ),
      ),
    )
    .orderBy(desc(mistakes.lastAt), desc(mistakes.id))
    .limit(args.limit);
  return rows.map((r) => ({
    ...r,
    lastAt: iso(r.lastAt),
    resolvedAt: r.resolvedAt === null ? null : iso(r.resolvedAt),
  }));
}

export interface RetryMistakeRow {
  readonly exerciseId: string;
  readonly type: string;
  readonly payload: unknown;
  readonly irtDifficulty: number | null;
  readonly irtDiscrimination: number | null;
  readonly medianElapsedMs: number | null;
  /** Characters in a single-string answer, for sizing a typed gap (P112). Not the answer. */
  readonly answerLength: number | null;
  /** The learner's recognition card for the exercise's target, when one exists. */
  readonly srsCardId: string | null;
}

/**
 * Open mistakes whose exercise is still live and of a type the caller can grade,
 * oldest `last_at` first. `02 §8.2` asks for 10; the caller passes the cap.
 *
 * The card join is the lesson's targeting rule: a sense exercise matches the
 * recognition card for that sense, a skill exercise the recognition card for that
 * skill (`findOrCreateCard` in `learn.ts`).
 */
export async function listRetryMistakes(
  db: Database,
  args: {
    readonly userId: string;
    readonly limit: number;
    readonly types: readonly string[];
  },
): Promise<RetryMistakeRow[]> {
  if (args.types.length === 0) return [];
  const rows = await db
    .select({
      exerciseId: mistakes.exerciseId,
      type: exercises.type,
      payload: exercises.payload,
      irtDifficulty: exercises.irtDifficulty,
      irtDiscrimination: exercises.irtDiscrimination,
      medianElapsedMs: exercises.medianElapsedMs,
      answerLength: answerLengthColumn,
      srsCardId: srsCards.id,
    })
    .from(mistakes)
    .innerJoin(exercises, eq(exercises.id, mistakes.exerciseId))
    .leftJoin(
      srsCards,
      and(
        eq(srsCards.userId, mistakes.userId),
        eq(srsCards.direction, 'recognition'),
        or(
          and(
            isNotNull(exercises.senseId),
            eq(srsCards.wordSenseId, exercises.senseId),
            eq(srsCards.targetType, 'word_sense'),
          ),
          and(
            isNull(exercises.senseId),
            isNotNull(exercises.skillId),
            eq(srsCards.skillId, exercises.skillId),
            eq(srsCards.targetType, 'skill'),
          ),
        ),
      ),
    )
    .where(
      and(
        eq(mistakes.userId, args.userId),
        isNull(mistakes.resolvedAt),
        eq(exercises.status, 'live'),
        inArray(exercises.type, [...args.types]),
      ),
    )
    .orderBy(asc(mistakes.lastAt), asc(mistakes.id))
    .limit(args.limit);
  return rows;
}

export interface MistakeOutcome {
  readonly consecutiveCorrects: number;
  readonly resolvedAt: string | null;
}

/** The learner's ledger row for one exercise, open or resolved. Null if none. */
export async function findLearnerMistake(
  db: Database,
  userId: string,
  exerciseId: string,
): Promise<MistakeOutcome | null> {
  const [row] = await db
    .select({
      consecutiveCorrects: mistakes.consecutiveCorrects,
      resolvedAt: mistakes.resolvedAt,
    })
    .from(mistakes)
    .where(and(eq(mistakes.userId, userId), eq(mistakes.exerciseId, exerciseId)))
    .limit(1);
  if (row === undefined) return null;
  return {
    consecutiveCorrects: row.consecutiveCorrects,
    resolvedAt: row.resolvedAt === null ? null : iso(row.resolvedAt),
  };
}
