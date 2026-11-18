import {
  addDays,
  allowedReviewExerciseTypes,
  buildReviewQueue,
  localDate,
  newCardsRemaining,
  pickReviewExercise,
  startOfLocalDayUtc,
  type Card,
  type Clock,
  type DueCard,
} from '@boro/learning-engine';
import { ReviewQueueResponse, type Exercise } from '@boro/schemas';
import {
  countIntroducedBetween,
  countNewCards,
  findReviewLearner,
  listDueCards,
  listEarliestUnitsForSenses,
  listReviewExercises,
  type Database,
  type ReviewCardRow,
  type ReviewExerciseRow,
} from '@boro/db';
import { ZodError, type ZodType } from 'zod';
import { AppError, UnauthenticatedError } from '../../common/errors/app-error.js';

/**
 * Today's review queue — ring 2.
 *
 * It loads rows and returns a DTO. Ordering, the session cap, the per-skill
 * diversity, which exercise types a card may show, and how many new cards are
 * left today all come from `packages/learning-engine`. Nothing is written.
 */
export class ReviewService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  async queue(userId: string, limit: number): Promise<ReviewQueueResponse> {
    const now = this.clock.now();
    const nowIso = new Date(now).toISOString();

    const learner = await findReviewLearner(this.db, userId);
    if (learner === null) {
      // The guard just resolved this id. A missing row means it was deleted
      // between the check and the read.
      throw new UnauthenticatedError('UNAUTHENTICATED');
    }
    if (learner.dailyGoalXp === null) {
      // `createAccount` inserts the profile in the same transaction as the user.
      // A user without one is a broken row, not a learner who chose no goal.
      throw new AppError('INTERNAL', { detail: 'learner has no profile' });
    }

    const offset = tzOffsetMinutes(learner.timezone, now);
    const today = localDate(now, offset);
    const startIso = new Date(startOfLocalDayUtc(today, offset)).toISOString();
    const endIso = new Date(startOfLocalDayUtc(addDays(today, 1), offset)).toISOString();

    const [dueRows, newAvailable, introducedToday] = await Promise.all([
      listDueCards(this.db, userId, nowIso),
      countNewCards(this.db, userId),
      countIntroducedBetween(this.db, userId, startIso, endIso),
    ]);

    const senseIds = uniqueIds(dueRows.map((row) => row.wordSenseId));
    const [exercises, unitBySense] = await Promise.all([
      listReviewExercises(this.db, senseIds, uniqueIds(dueRows.map((row) => row.skillId))),
      listEarliestUnitsForSenses(this.db, senseIds),
    ]);

    // 07 §15 GQ12: a due card the session cannot serve is dropped before the cap.
    // It is not queued, it does not take a slot under `limit`, and it is not
    // counted in `dueTotal`. Nothing is written. Listing those cards on the
    // content-quality dashboard is T-072.
    const servable: { row: ReviewCardRow; due: DueCard; exercise: ReviewExerciseRow }[] = [];
    for (const row of dueRows) {
      const allowed = allowedReviewExerciseTypes(row.state, row.scheduledDays ?? 0);
      const picked = pickReviewExercise(candidatesFor(row, exercises), allowed, row.reps);
      if (picked === null) continue;
      servable.push({
        row,
        due: { card: toEngineCard(row), skillKey: skillKeyFor(row, unitBySense) } satisfies DueCard,
        exercise: picked,
      });
    }

    // `buildReviewQueue` returns the same objects it was given. It does not clone.
    // `dueTotal` is the servable count, including cards the cap held back.
    const queued = buildReviewQueue(
      servable.map((item) => item.due),
      now,
      { limit },
    );
    const byDue = new Map(servable.map((item) => [item.due, item]));

    const cards = [];
    for (const due of queued.cards) {
      const item = byDue.get(due);
      if (item === undefined) {
        // Servable cards are the only ones handed to the queue. A miss here is
        // this function losing a row, which a null exercise pick no longer is.
        throw new AppError('INTERNAL', { detail: 'review queue lost a card' });
      }
      cards.push({
        card: toSrsCard(item.row),
        exercise: toExercise(item.exercise),
        itemId: item.exercise.id,
      });
    }

    return parseOwnResponse(ReviewQueueResponse, {
      cards,
      dueTotal: queued.dueTotal,
      newAvailable,
      newCardsAllowedToday: newCardsRemaining(learner.dailyGoalXp, introducedToday),
    });
  }
}

/**
 * Minutes east of UTC for `timeZone` at `utcMs`, from `Intl` — never from the
 * server's own zone (`CLAUDE.md §5`). The engine then turns that offset into the
 * local day's UTC bounds.
 *
 * Hour 24 is left alone: `Date.UTC` rolls it into the next day, which is what
 * 24:00 means. Clamping it to 0 without rolling the date would be a day early.
 */
function tzOffsetMinutes(timeZone: string, utcMs: number): number {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(new Date(utcMs));
  } catch (err: unknown) {
    throw new AppError('INTERNAL', {
      detail: 'users.timezone is not an IANA zone',
      meta: { timeZone },
      cause: err,
    });
  }

  const value = (type: Intl.DateTimeFormatPartTypes): number => {
    const part = parts.find((p) => p.type === type)?.value;
    if (part === undefined) {
      throw new AppError('INTERNAL', {
        detail: 'could not read a local-time field',
        meta: { timeZone, type },
      });
    }
    return Number(part);
  };

  const asUtc = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second'),
  );
  return Math.round((asUtc - utcMs) / 60_000);
}

/**
 * What `buildReviewQueue` groups by (`07 §15` GQ11).
 *
 * A skill card uses the skill's slug. A word-sense card uses `unit:<id>` of the
 * earliest live unit that introduces it: a `lesson_words` row with `role =
 * 'teaches'`, matched on `sense_id`, or on `word_id` when `sense_id` is null, and
 * only when the lesson and the unit are both `live`. Earliest is the lowest
 * `units.ordinal`, then `units.id`. No such unit keeps `word_sense:<sense_id>`,
 * so two untaught senses do not share a bucket. A phoneme card and a collocation
 * card keep their own key.
 */
function skillKeyFor(row: ReviewCardRow, unitBySense: ReadonlyMap<string, string>): string {
  if (row.skillSlug !== null) return row.skillSlug;
  if (row.wordSenseId !== null) {
    const unitId = unitBySense.get(row.wordSenseId);
    if (unitId !== undefined) return `unit:${unitId}`;
    return `word_sense:${row.wordSenseId}`;
  }
  if (row.phoneme !== null) return `phoneme:${row.phoneme}`;
  if (row.collocation !== null) return `collocation:${row.collocation}`;
  return row.id;
}

function candidatesFor(
  row: ReviewCardRow,
  rows: readonly ReviewExerciseRow[],
): ReviewExerciseRow[] {
  if (row.wordSenseId !== null) return rows.filter((e) => e.senseId === row.wordSenseId);
  if (row.skillId !== null) return rows.filter((e) => e.skillId === row.skillId);
  // TODO(spec): the brief matches exercises for word_sense and skill only.
  return [];
}

function uniqueIds(ids: readonly (string | null)[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (id === null || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * The queue comparator reads `state`, `due` and `scheduledDays` only.
 *
 * `learningSteps` is 0 because `srs_cards` has no column for it (DBQ4). This path
 * does not schedule, so the missing step cannot change the order or the card the
 * client sees.
 *
 * A null `scheduledDays` is "no interval yet". `overdueRatio` already treats 0
 * that way (it compares against one day rather than dividing by zero).
 */
function toEngineCard(row: ReviewCardRow): Card {
  return {
    state: row.state,
    stability: row.stability ?? 0,
    difficulty: row.difficulty ?? 1,
    due: Date.parse(row.dueAt),
    lastReviewAt: row.lastReviewAt === null ? null : Date.parse(row.lastReviewAt),
    reps: row.reps,
    lapses: row.lapses,
    elapsedDays: row.elapsedDays ?? 0,
    scheduledDays: row.scheduledDays ?? 0,
    learningSteps: 0,
    maturedAt: row.maturedAt === null ? null : Date.parse(row.maturedAt),
  };
}

function toSrsCard(row: ReviewCardRow): unknown {
  return {
    id: row.id,
    wordSenseId: row.wordSenseId,
    skillId: row.skillId,
    direction: row.direction,
    state: row.state,
    stability: row.stability,
    difficulty: row.difficulty,
    due: new Date(row.dueAt).toISOString(),
    lastReviewedAt: row.lastReviewAt === null ? null : new Date(row.lastReviewAt).toISOString(),
    reps: row.reps,
    lapses: row.lapses,
    // Same reading as `toEngineCard`: no interval yet is 0, which the contract
    // can express and a null cannot.
    scheduledDays: row.scheduledDays ?? 0,
    maturedAt: row.maturedAt === null ? null : new Date(row.maturedAt).toISOString(),
    // The query already dropped suspended rows.
    suspended: false,
  };
}

/** The learner's copy of an item. The answer key is not selected, so it cannot leak. */
function toExercise(row: ReviewExerciseRow): Exercise {
  const payload = row.payload as Record<string, unknown>;
  return {
    ...payload,
    id: row.id,
    type: row.type,
    ...(row.irtDifficulty !== null ? { irtDifficulty: row.irtDifficulty } : {}),
    ...(row.irtDiscrimination !== null ? { irtDiscrimination: row.irtDiscrimination } : {}),
    ...(row.medianElapsedMs !== null ? { medianElapsedMs: row.medianElapsedMs } : {}),
  } as Exercise;
}

/**
 * Validates what the server is about to send against the contract.
 *
 * A failure here is our bug — bad content, or a row the DTO cannot express — so it
 * must not come back as a 422 pointing at a query the client got right. `INTERNAL`
 * keeps the detail in the log. Same rule as `learn.service.ts`.
 */
function parseOwnResponse<T>(schema: ZodType<T>, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (err: unknown) {
    if (err instanceof ZodError) {
      throw new AppError('INTERNAL', {
        detail: 'The server built a response that does not match its own contract',
        meta: { issues: err.issues.map((i) => `${i.path.join('.')}: ${i.code}`) },
        cause: err,
      });
    }
    throw err;
  }
}
