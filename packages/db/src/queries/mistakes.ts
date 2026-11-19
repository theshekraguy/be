/**
 * The Mistake Ledger, write side — ring 3. `03 RV-2`, `06 §7.3`.
 *
 * Runs inside the transaction that appends the review (`recordReview`), so a replayed
 * answer — which fails at the review's idempotency key — can never count a miss or a
 * correct twice. The rule itself is the engine's (`mistakeStep`), passed in as `decide`.
 */
import { and, eq, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { mistakes } from '../schema/learning.js';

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
