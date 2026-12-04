/**
 * Review-queue queries — ring 3.
 *
 * Read-only. The queue decides nothing: which cards are due, which exercise a card
 * may show, and how many new cards remain today all come from `packages/learning-engine`.
 * These functions only load the rows the service hands to it.
 *
 * Indexes this path can use today (`06 §7.1`, `06 §16`):
 * - `srs_cards_due_idx (user_id, due_at) WHERE state IN ('learning','review','relearning')`
 * - `srs_cards_new_idx (user_id, created_at) WHERE state = 'new'`
 * - `exercises_skill_idx (skill_id) WHERE status = 'live'`
 * - `word_senses` primary key, then `lessons` and `units` primary keys, for the
 *   earliest-unit lookup (`listEarliestUnitsForSenses`)
 *
 * - `exercises_sense_id_fk_idx`, `lesson_words_sense_id_fk_idx` and
 *   `lesson_words_word_id_fk_idx`, from `migrations/0006_fk_indexes.sql` (DBQ1)
 *
 * There is still no index on `srs_cards.introduced_at` (T-030a).
 */
import { and, asc, eq, gte, inArray, isNull, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import type { Database } from '../client.js';
import {
  exercises,
  lessonWords,
  lessons,
  skills,
  units,
  wordSenses,
} from '../schema/curriculum.js';
import { userProfiles, users } from '../schema/identity.js';
import { srsCards } from '../schema/learning.js';
import { answerLengthColumn } from './gapLength.js';

export interface ReviewLearner {
  readonly timezone: string;
  /** Null when the user row exists and the profile row does not. */
  readonly dailyGoalXp: number | null;
}

/**
 * Timezone lives on `users`; the daily goal lives on `user_profiles`.
 *
 * Two reads rather than a left join: a missing user and a user without a profile
 * are different rows, and `createAccount` inserts both in one transaction, so a
 * null goal is a broken row the service reports as `INTERNAL`.
 */
export async function findReviewLearner(
  db: Database,
  userId: string,
): Promise<ReviewLearner | null> {
  const userRows = await db
    .select({ timezone: users.timezone })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const user = userRows[0];
  if (user === undefined) return null;

  const profileRows = await db
    .select({ dailyGoalXp: userProfiles.dailyGoalXp })
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId))
    .limit(1);
  return { timezone: user.timezone, dailyGoalXp: profileRows[0]?.dailyGoalXp ?? null };
}

export interface ReviewCardRow {
  readonly id: string;
  readonly wordSenseId: string | null;
  readonly skillId: string | null;
  /** The skill's slug when the card targets a skill; otherwise null. */
  readonly skillSlug: string | null;
  readonly phoneme: string | null;
  readonly collocation: string | null;
  readonly direction: string;
  readonly state: 'learning' | 'review' | 'relearning';
  readonly stability: number | null;
  readonly difficulty: number | null;
  readonly dueAt: string;
  readonly lastReviewAt: string | null;
  readonly reps: number;
  readonly lapses: number;
  readonly elapsedDays: number | null;
  readonly scheduledDays: number | null;
  readonly maturedAt: string | null;
}

const DUE_STATES = ['learning', 'review', 'relearning'] as const;

/**
 * Every due card for this learner, uncapped.
 *
 * Due means `state` is still in the scheduler, the card is not suspended, and
 * `due_at <= now`. `new` is never due (`due_at` may be null). The service caps
 * and orders the rows with `buildReviewQueue`; this query does not.
 */
export async function listDueCards(
  db: Database,
  userId: string,
  nowIso: string,
): Promise<ReviewCardRow[]> {
  const rows = await db
    .select({
      id: srsCards.id,
      wordSenseId: srsCards.wordSenseId,
      skillId: srsCards.skillId,
      skillSlug: skills.slug,
      phoneme: srsCards.phoneme,
      collocation: srsCards.collocation,
      direction: srsCards.direction,
      state: srsCards.state,
      stability: srsCards.stability,
      difficulty: srsCards.difficulty,
      dueAt: srsCards.dueAt,
      lastReviewAt: srsCards.lastReviewAt,
      reps: srsCards.reps,
      lapses: srsCards.lapses,
      elapsedDays: srsCards.elapsedDays,
      scheduledDays: srsCards.scheduledDays,
      maturedAt: srsCards.maturedAt,
    })
    .from(srsCards)
    .leftJoin(skills, eq(skills.id, srsCards.skillId))
    .where(
      and(
        eq(srsCards.userId, userId),
        inArray(srsCards.state, [...DUE_STATES]),
        isNull(srsCards.suspendedAt),
        lte(srsCards.dueAt, nowIso),
      ),
    );

  const due: ReviewCardRow[] = [];
  for (const row of rows) {
    if (row.dueAt === null) continue;
    if (row.state !== 'learning' && row.state !== 'review' && row.state !== 'relearning') continue;
    due.push({ ...row, dueAt: row.dueAt, state: row.state });
  }
  return due;
}

/** `state = 'new'` and not suspended. The badge's "new cards waiting" figure. */
export async function countNewCards(db: Database, userId: string): Promise<number> {
  return countCards(
    db,
    and(eq(srsCards.userId, userId), eq(srsCards.state, 'new'), isNull(srsCards.suspendedAt)),
  );
}

/**
 * Cards whose `introduced_at` falls in `[startIso, endIso)`.
 *
 * The window is the learner's local day, computed in the service from
 * `users.timezone`. This query does not know what a day is.
 */
export async function countIntroducedBetween(
  db: Database,
  userId: string,
  startIso: string,
  endIso: string,
): Promise<number> {
  return countCards(
    db,
    and(
      eq(srsCards.userId, userId),
      gte(srsCards.introducedAt, startIso),
      lt(srsCards.introducedAt, endIso),
    ),
  );
}

async function countCards(db: Database, where: SQL | undefined): Promise<number> {
  const rows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(srsCards)
    .where(where);
  return Number(rows[0]?.n ?? 0);
}

export interface ReviewExerciseRow {
  readonly id: string;
  readonly type: string;
  readonly payload: unknown;
  readonly skillId: string | null;
  readonly senseId: string | null;
  readonly irtDifficulty: number | null;
  readonly irtDiscrimination: number | null;
  readonly medianElapsedMs: number | null;
  /** Characters in a single-string answer, for sizing a typed gap (P112). Not the answer. */
  readonly answerLength: number | null;
}

/**
 * Live, non-exam exercises for the given targets.
 *
 * A word-sense card matches `exercises.sense_id`. A skill card matches
 * `exercises.skill_id`. The answer key is not selected: this path never grades.
 * An empty target list is not a query — `IN ()` is a syntax error, and it would
 * mean "every exercise".
 */
export async function listReviewExercises(
  db: Database,
  senseIds: readonly string[],
  skillIds: readonly string[],
): Promise<ReviewExerciseRow[]> {
  const senses = [...senseIds];
  const skillIdList = [...skillIds];
  if (senses.length === 0 && skillIdList.length === 0) return [];

  return db
    .select({
      id: exercises.id,
      type: exercises.type,
      payload: exercises.payload,
      skillId: exercises.skillId,
      senseId: exercises.senseId,
      irtDifficulty: exercises.irtDifficulty,
      irtDiscrimination: exercises.irtDiscrimination,
      medianElapsedMs: exercises.medianElapsedMs,
      answerLength: answerLengthColumn,
    })
    .from(exercises)
    .where(
      and(
        eq(exercises.status, 'live'),
        eq(exercises.isExamOnly, false),
        targetClause(senses, skillIdList),
      ),
    );
}

function targetClause(senseIds: string[], skillIds: string[]): SQL {
  if (senseIds.length > 0 && skillIds.length > 0) {
    const both = or(inArray(exercises.senseId, senseIds), inArray(exercises.skillId, skillIds));
    if (both === undefined) throw new Error('review exercise target clause was empty');
    return both;
  }
  if (senseIds.length > 0) return inArray(exercises.senseId, senseIds);
  return inArray(exercises.skillId, skillIds);
}

/**
 * Earliest live unit that introduces each sense (`07 §15` GQ11).
 *
 * "Introduces" is a `lesson_words` row with `role = 'teaches'` whose lesson and
 * unit are both `live`. The row matches when `sense_id` is this sense, or when
 * `sense_id` is null and `word_id` is the sense's word — the lesson teaches the
 * word without naming a sense. Earliest is the lowest `units.ordinal`, then the
 * lowest `units.id`. A sense with no such row is absent, not mapped to null.
 *
 * One round trip. An empty id list is not a query — `IN ()` is a syntax error,
 * and it would mean "every sense".
 *
 * The sense ids hit `word_senses`' primary key; the join into `lesson_words` uses
 * its `sense_id` and `word_id` FK indexes (`0006`); `lessons` and `units` are
 * primary-key lookups.
 */
export async function listEarliestUnitsForSenses(
  db: Database,
  senseIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const ids = [...senseIds];
  if (ids.length === 0) return new Map();

  const wordLevel = and(isNull(lessonWords.senseId), eq(lessonWords.wordId, wordSenses.wordId));
  if (wordLevel === undefined) throw new Error('earliest-unit word match was empty');
  const match = or(eq(lessonWords.senseId, wordSenses.id), wordLevel);
  if (match === undefined) throw new Error('earliest-unit match clause was empty');

  const rows = await db
    .selectDistinctOn([wordSenses.id], {
      senseId: wordSenses.id,
      unitId: units.id,
    })
    .from(wordSenses)
    .innerJoin(lessonWords, match)
    .innerJoin(lessons, eq(lessons.id, lessonWords.lessonId))
    .innerJoin(units, eq(units.id, lessons.unitId))
    .where(
      and(
        inArray(wordSenses.id, ids),
        eq(lessonWords.role, 'teaches'),
        eq(lessons.status, 'live'),
        eq(units.status, 'live'),
      ),
    )
    .orderBy(asc(wordSenses.id), asc(units.ordinal), asc(units.id));

  return new Map(rows.map((row) => [row.senseId, row.unitId]));
}
