import {
  addDays,
  buildReviewQueue,
  localDate,
  newCardsRemaining,
  startOfLocalDayUtc,
  type Clock,
} from '@boro/learning-engine';
import { ReviewQueueResponse, type Exercise } from '@boro/schemas';
import {
  countIntroducedBetween,
  countNewCards,
  findReviewLearner,
  type Database,
  type ReviewCardRow,
  type ReviewExerciseRow,
} from '@boro/db';
import { ZodError, type ZodType } from 'zod';
import { AppError, UnauthenticatedError } from '../../common/errors/app-error.js';
import { loadServableDue } from './servable-due.js';
import { withGapLength } from '../learn/gapLength.js';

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

    const [servable, newAvailable, introducedToday] = await Promise.all([
      loadServableDue(this.db, userId, nowIso),
      countNewCards(this.db, userId),
      countIntroducedBetween(this.db, userId, startIso, endIso),
    ]);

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
export function tzOffsetMinutes(timeZone: string, utcMs: number): number {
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

export function toSrsCard(row: ReviewCardRow): unknown {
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
export function toExercise(row: ReviewExerciseRow): Exercise {
  const payload = row.payload as Record<string, unknown>;
  return withGapLength(
    {
      ...payload,
      id: row.id,
      type: row.type,
      ...(row.irtDifficulty !== null ? { irtDifficulty: row.irtDifficulty } : {}),
      ...(row.irtDiscrimination !== null ? { irtDiscrimination: row.irtDiscrimination } : {}),
      ...(row.medianElapsedMs !== null ? { medianElapsedMs: row.medianElapsedMs } : {}),
    },
    row.answerLength,
  ) as Exercise;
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
