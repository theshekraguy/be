/**
 * The content-quality dashboard read — ring 3. `20 §5.3` screen 2, `09 §5.2`,
 * `06 §16` (`exercises_quality_idx`). The nightly job fills the columns; this only
 * reads them. Thresholds are arguments so the SQL uses the engine's `CONTENT_QUALITY`
 * and not a second copy of the numbers.
 */
import { and, desc, eq, gt, gte, isNotNull, lt, or } from 'drizzle-orm';
import type { Database } from '../client.js';
import { exercises } from '../schema/curriculum.js';

export interface QualityThresholds {
  readonly minAttempts: number;
  readonly tooEasyAbove: number;
  readonly tooHardBelow: number;
  readonly minDiscrimination: number;
}

export type QualityFlagFilter = 'too_easy' | 'too_hard' | 'non_discriminating';

export interface QualityListRow {
  readonly exerciseId: string;
  readonly lessonId: string | null;
  readonly type: string;
  readonly attempts: number;
  readonly correctRate: number | null;
  readonly medianElapsedMs: number | null;
  readonly irtDiscrimination: number | null;
}

/**
 * Live exercises with at least `minAttempts`, most attempts first, id descending on
 * a tie — the same keyset shape as `pageAudit` and `listContent`. With no `flag`,
 * the row must match at least one problem; with a `flag`, it must match that one.
 * A null rate does not match either rate cut, and a null discrimination does not
 * match the discrimination cut (SQL's three-valued comparison).
 */
export async function listQualityItems(
  db: Database,
  args: {
    readonly limit: number;
    readonly after: { readonly attempts: number; readonly id: string } | null;
    readonly flag?: QualityFlagFilter | undefined;
    readonly thresholds: QualityThresholds;
  },
): Promise<QualityListRow[]> {
  const t = args.thresholds;
  const tooEasy = gt(exercises.correctRate, t.tooEasyAbove);
  const tooHard = lt(exercises.correctRate, t.tooHardBelow);
  const nonDiscriminating = and(
    isNotNull(exercises.irtDiscrimination),
    lt(exercises.irtDiscrimination, t.minDiscrimination),
  );
  const problem =
    args.flag === 'too_easy'
      ? tooEasy
      : args.flag === 'too_hard'
        ? tooHard
        : args.flag === 'non_discriminating'
          ? nonDiscriminating
          : or(tooEasy, tooHard, nonDiscriminating);
  const filters = [
    eq(exercises.status, 'live'),
    gte(exercises.attemptsCount, t.minAttempts),
    problem,
    args.after === null
      ? undefined
      : or(
          lt(exercises.attemptsCount, args.after.attempts),
          and(eq(exercises.attemptsCount, args.after.attempts), lt(exercises.id, args.after.id)),
        ),
  ].filter((f) => f !== undefined);
  return db
    .select({
      exerciseId: exercises.id,
      lessonId: exercises.lessonId,
      type: exercises.type,
      attempts: exercises.attemptsCount,
      correctRate: exercises.correctRate,
      medianElapsedMs: exercises.medianElapsedMs,
      irtDiscrimination: exercises.irtDiscrimination,
    })
    .from(exercises)
    .where(and(...filters))
    .orderBy(desc(exercises.attemptsCount), desc(exercises.id))
    .limit(args.limit);
}
