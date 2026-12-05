import {
  DEFAULT_SRS,
  MISTAKE_LEDGER,
  cardTargetOf,
  deriveRating,
  scheduleCard,
  thresholds,
  type Clock,
} from '@boro/learning-engine';

import {
  IsoDateTime,
  MistakeAnswerResponse,
  MistakeListResponse,
  MistakeRetryResponse,
  Uuid,
  type CursorQuery,
  type Exercise,
  type SubmitAnswerRequest,
} from '@boro/schemas';
import {
  findLearnerMistake,
  findLiveExercise,
  findOrCreateCard,
  listOpenMistakes,
  listRetryMistakes,
  recordReview,
  type Database,
} from '@boro/db';
import { AppError, NotFoundError } from '../../common/errors/app-error.js';
import { clientInstant } from '../../common/time/client-time.js';
import { CLIENT_RENDERED_TYPES } from '../learn/clientTypes.js';
import { withGapLength } from '../learn/gapLength.js';
import {
  MAX_TRUSTED_ELAPSED_MS,
  assertServerGraded,
  gradeItem,
  missedReveal,
  mistakeWrite,
  parseOwnResponse,
  toEngineCard,
} from '../learn/learn.service.js';
import { mistakeDisplay, mistakePromptOf } from './mistake-display.js';

/**
 * The Mistake Ledger, read side — ring 2. `03 RV-2`, `02 §8.2`.
 *
 * Listing and the retry set are reads. Grading a retry is the same card write as a
 * lesson answer (`findOrCreateCard`, `deriveRating`, `scheduleCard`, `recordReview`
 * with `mistakeWrite`) and nothing else: no XP, GP, pearls, hearts or streak in
 * v0.1. The answer still counts as a review (I3).
 */
export class MistakesService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  async list(userId: string, q: CursorQuery): Promise<MistakeListResponse> {
    const after = q.cursor === undefined ? null : decodeCursor(q.cursor);
    // One extra row tells us whether there is a next page without a COUNT.
    const rows = await listOpenMistakes(this.db, { userId, limit: q.limit + 1, after });
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return parseOwnResponse(MistakeListResponse, {
      data: page.map((row) => {
        const shown = mistakeDisplay(row.givenAnswer, row.correctAnswer, row.payload);
        return {
          id: row.id,
          exerciseId: row.exerciseId,
          skillKey: skillKeyOf(row.payload),
          errorPatternId: row.errorPatternId,
          // No reviewed error-pattern content exists in v0.1. Grouping waits.
          patternLabel: null,
          prompt: mistakePromptOf(row.payload),
          givenAnswer: shown.givenAnswer,
          expectedAnswer: shown.expectedAnswer,
          occurredAt: row.lastAt,
          consecutiveCorrects: row.consecutiveCorrects,
          resolvedAt: row.resolvedAt,
        };
      }),
      nextCursor:
        rows.length > q.limit && last !== undefined
          ? encodeCursor({ lastAt: last.lastAt, id: last.id })
          : null,
    });
  }

  async retry(userId: string): Promise<MistakeRetryResponse> {
    const rows = await listRetryMistakes(this.db, {
      userId,
      limit: MISTAKE_LEDGER.retryQuizSize,
      types: CLIENT_RENDERED_TYPES,
    });
    return parseOwnResponse(MistakeRetryResponse, {
      items: rows.map((row, position) => ({
        itemId: row.exerciseId,
        exercise: toClientExercise(row),
        source: 'mistake_ledger' as const,
        srsCardId: row.srsCardId,
        position,
      })),
    });
  }

  async answer(
    userId: string,
    exerciseId: string,
    req: SubmitAnswerRequest,
    idempotencyKey: string,
  ): Promise<MistakeAnswerResponse> {
    if (req.itemId !== exerciseId) {
      throw new AppError('VALIDATION_FAILED', {
        detail: 'itemId must equal the exercise id in the path',
        meta: { exerciseId, itemId: req.itemId },
      });
    }

    const open = await findLearnerMistake(this.db, userId, exerciseId);
    if (open === null || open.resolvedAt !== null) {
      throw new NotFoundError('MISTAKE_NOT_FOUND', { meta: { exerciseId } });
    }

    const exercise = await findLiveExercise(this.db, exerciseId);
    if (exercise === null) {
      // TODO(spec): an open row whose exercise is no longer live has no specified
      // code. Refuse before any write. The retry set already hides it.
      throw new AppError('VALIDATION_FAILED', {
        detail: 'exercise is not live',
        meta: { exerciseId },
      });
    }
    assertServerGraded(exercise.type, exerciseId);

    // EXT-1: refuse before grading or any write when the exercise has nothing to remember.
    const target = cardTargetOf({ senseId: exercise.senseId, skillId: exercise.skillId });
    if (target === null) {
      throw new AppError('EXERCISE_TARGET_MISSING', { meta: { exerciseId: exercise.id } });
    }

    // An offline retry keeps the moment it was done (P39), never a future one and
    // never one older than `C.time.maxClientLagDays` (AQ30, P131: clamped).
    const atMs = clientInstant(req.clientTs, this.clock, 'mistake.retry');
    const at = new Date(atMs).toISOString();
    const graded = gradeItem(exercise, req);
    const correct = graded.result.ok;
    const rating = deriveRating(
      {
        correct,
        attemptNo: req.attemptNo,
        usedHint: req.usedHint,
        usedExplain: req.usedExplain,
        elapsedMs: Math.min(req.elapsedMs, MAX_TRUSTED_ELAPSED_MS),
        productionType: graded.production,
      },
      thresholds({ type: exercise.type, medianElapsedMs: exercise.medianElapsedMs }),
    );

    // The lesson's targeting rule, so a retry and a lesson write the same card (I3).
    const cardRow = await findOrCreateCard(
      this.db,
      {
        userId,
        targetType: target.targetType,
        wordSenseId: target.targetType === 'word_sense' ? target.wordSenseId : null,
        skillId: target.targetType === 'skill' ? target.skillId : null,
        direction: 'recognition',
      },
      at,
    );
    const result = scheduleCard(toEngineCard(cardRow), rating, atMs, DEFAULT_SRS);
    const due = new Date(result.card.due).toISOString();

    // One transaction: append the review, derive the card, move the ledger.
    // No reward path — a retry earns nothing in v0.1.
    await recordReview(
      this.db,
      {
        cardId: cardRow.id,
        userId,
        rating,
        stateBefore: cardRow.state,
        stabilityBefore: cardRow.stability,
        difficultyBefore: cardRow.difficulty,
        stabilityAfter: result.card.stability,
        difficultyAfter: result.card.difficulty,
        elapsedDays: result.review.elapsedDays,
        scheduledDays: result.card.scheduledDays,
        dueAfter: due,
        elapsedMs: req.elapsedMs,
        exerciseId: exercise.id,
        sessionId: null,
        reviewedAt: at,
        idempotencyKey,
      },
      {
        state: result.card.state,
        stability: result.card.stability,
        difficulty: result.card.difficulty,
        dueAt: due,
        lastReviewAt: at,
        reps: result.card.reps,
        lapses: result.card.lapses,
        elapsedDays: result.card.elapsedDays,
        scheduledDays: result.card.scheduledDays,
        learningSteps: result.card.learningSteps,
        maturedNow: result.maturedNow,
      },
      mistakeWrite(exercise, req, correct, graded.expected, atMs, graded.expectedPairs),
    );

    const after = await findLearnerMistake(this.db, userId, exerciseId);
    if (after === null) {
      throw new AppError('INTERNAL', { detail: 'mistake row vanished after its review' });
    }

    return parseOwnResponse(MistakeAnswerResponse, {
      correct,
      matchKind: graded.result.kind,
      ...missedReveal(graded),
      srsUpdate: {
        cardId: cardRow.id,
        stability: result.card.stability,
        difficulty: result.card.difficulty,
        due,
        state: result.card.state,
        scheduledDays: result.card.scheduledDays,
        maturedNow: result.maturedNow,
      },
      consecutiveCorrects: after.consecutiveCorrects,
      resolved: after.resolvedAt !== null,
    });
  }
}

interface MistakeCursor {
  readonly lastAt: string;
  readonly id: string;
}

function encodeCursor(c: MistakeCursor): string {
  return Buffer.from(JSON.stringify(c), 'utf8').toString('base64url');
}

/** An unreadable cursor is the client's mistake, not ours: 422, never a 500. */
function decodeCursor(raw: string): MistakeCursor {
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Partial<MistakeCursor>;
    if (
      typeof c.lastAt === 'string' &&
      typeof c.id === 'string' &&
      IsoDateTime.safeParse(c.lastAt).success &&
      Uuid.safeParse(c.id).success
    ) {
      return { lastAt: c.lastAt, id: c.id };
    }
  } catch {
    // fall through
  }
  throw new AppError('VALIDATION_FAILED', { detail: 'cursor is not a mistake cursor' });
}

/** `skillKey` lives on the exercise payload, which is the learner-facing item. */
function skillKeyOf(payload: unknown): unknown {
  if (payload !== null && typeof payload === 'object' && 'skillKey' in payload) {
    return (payload as { skillKey?: unknown }).skillKey;
  }
  return undefined;
}

/** The learner's copy of an item. The answer key is not selected, so it cannot leak. */
function toClientExercise(row: {
  readonly exerciseId: string;
  readonly type: string;
  readonly payload: unknown;
  readonly irtDifficulty: number | null;
  readonly irtDiscrimination: number | null;
  readonly medianElapsedMs: number | null;
  readonly answerLength: number | null;
}): Exercise {
  const payload = row.payload as Record<string, unknown>;
  return withGapLength(
    {
      ...payload,
      id: row.exerciseId,
      type: row.type,
      ...(row.irtDifficulty !== null ? { irtDifficulty: row.irtDifficulty } : {}),
      ...(row.irtDiscrimination !== null ? { irtDiscrimination: row.irtDiscrimination } : {}),
      ...(row.medianElapsedMs !== null ? { medianElapsedMs: row.medianElapsedMs } : {}),
    },
    row.answerLength,
  ) as Exercise;
}
