import {
  DEFAULT_SRS,
  deriveRating,
  heartsEnabled,
  newCard,
  scheduleCard,
  thresholds,
  type Card,
  type Clock,
} from '@boro/learning-engine';
import {
  CreateSessionResponse,
  ExerciseAnswerKey,
  SubmitAnswerResponse,
  type CreateSessionRequest,
  type Exercise,
  type QueueItem,
  type SubmitAnswerRequest,
} from '@boro/schemas';
import {
  bumpSessionCounters,
  createLessonSession,
  findLiveLesson,
  findOpenSession,
  findOrCreateCard,
  listLessonExercises,
  recordReview,
  type CardRow,
  type Database,
  type ExerciseRow,
} from '@boro/db';
import { AppError, NotFoundError } from '../../common/errors/app-error.js';
import { ZodError, type ZodType } from 'zod';

/**
 * The lesson session — ring 2.
 *
 * It orchestrates and does no product arithmetic (CLAUDE.md §3.1): grading,
 * the FSRS rating and the schedule all come from `packages/learning-engine`. What
 * lives here is the order of operations, the transaction boundary and the DTO.
 *
 * **T-008 is a vertical slice, not T-026.** It serves one lesson's items and accepts
 * one answer so that the database, the engine, the API and the app meet. Deliberately
 * absent until T-026: adaptive selection, SRS injection, hearts persistence, the
 * combo ramp, XP/GP and `complete`. Where a response field has no source of truth
 * yet, it carries the value the docs define for a learner in this state — never an
 * invented one — and says so.
 */
export class LearnService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  async createSession(
    userId: string,
    accountAgeDays: number,
    req: CreateSessionRequest,
  ): Promise<CreateSessionResponse> {
    const lesson = await findLiveLesson(this.db, req.lessonId);
    if (lesson === null) {
      // `LESSON_NOT_FOUND` for both missing and not-live: whether an unpublished
      // lesson exists is not a learner's business.
      throw new NotFoundError('LESSON_NOT_FOUND', { meta: { lessonId: req.lessonId } });
    }

    const rows = await listLessonExercises(this.db, req.lessonId);
    if (rows.length === 0) {
      throw new AppError('LESSON_NOT_LIVE', {
        detail: 'The lesson is live but has no live exercises',
        meta: { lessonId: req.lessonId },
      });
    }

    const session = await createLessonSession(this.db, {
      userId,
      lessonId: lesson.id,
      lessonVersion: lesson.currentVersion,
      mode: req.mode === 'legendary' || req.mode === 'practice' ? req.mode : 'normal',
      itemCount: rows.length,
      // T-026 injects due cards (`07 §5`). Zero is the truth today, not a placeholder.
      srsInjected: 0,
      startedAt: req.clientStartedAt,
      clientTzOffsetMinutes: req.tzOffsetMinutes,
    });

    const enabled = lesson.heartsEnabled && heartsEnabled({ accountAgeDays, surface: 'lesson' });

    return parseOwnResponse(CreateSessionResponse, {
      sessionId: session.id,
      mode: session.mode,
      items: rows.map((row, i) => this.toQueueItem(row, i)),
      hearts: {
        // `02 §5.4`: hearts are disabled for the first 3 days, so a new account
        // genuinely has none to spend. Persistence lands with T-026.
        hearts: enabled ? 5 : null,
        max: 5,
        nextRefillAt: null,
        enabled,
      },
      srsInjected: 0,
      expiresAt: new Date(this.clock.now() + SESSION_TTL_MS).toISOString(),
    });
  }

  async submitAnswer(
    userId: string,
    sessionId: string,
    req: SubmitAnswerRequest,
    idempotencyKey: string | null,
  ): Promise<SubmitAnswerResponse> {
    const session = await findOpenSession(this.db, sessionId, userId);
    if (session === null) throw new NotFoundError('SESSION_NOT_FOUND', { meta: { sessionId } });
    if (session.lessonId === null) {
      throw new AppError('SESSION_NOT_FOUND', { detail: 'session has no lesson' });
    }

    const rows = await listLessonExercises(this.db, session.lessonId);
    const row = rows.find((r) => r.id === req.itemId);
    if (row === undefined) {
      throw new AppError('SESSION_ITEM_NOT_IN_QUEUE', { meta: { itemId: req.itemId } });
    }
    if (row.type !== 'mcq_text') {
      // Honest refusal rather than a half-grade. T-027/T-028 add the other types.
      throw new AppError('EXERCISE_TYPE_UNSUPPORTED', {
        detail: `T-008 serves mcq_text only; got ${row.type}`,
        meta: { itemId: req.itemId, type: row.type },
      });
    }

    const key = ExerciseAnswerKey.parse(row.answerKey);
    const correct = gradeMcq(req, key.correct);

    const reviewedAtMs = this.clock.now();
    const reviewedAt = new Date(reviewedAtMs).toISOString();

    const rating = deriveRating(
      {
        correct,
        attemptNo: req.attemptNo,
        usedHint: req.usedHint,
        usedExplain: req.usedExplain,
        // Server-side clamp: `07 §12.6` — client timing is advisory, never trusted.
        elapsedMs: Math.min(req.elapsedMs, MAX_TRUSTED_ELAPSED_MS),
        // A tap is recognition, not production, so EASY is never awarded (`07 §2.2`).
        productionType: false,
      },
      thresholds({ type: row.type, medianElapsedMs: row.medianElapsedMs }),
    );

    // I3: one memory engine. Even this slice writes to the same card store.
    const cardRow = await findOrCreateCard(
      this.db,
      {
        userId,
        targetType: row.senseId !== null ? 'word_sense' : 'skill',
        wordSenseId: row.senseId,
        skillId: row.senseId !== null ? null : row.skillId,
        direction: 'recognition',
      },
      reviewedAt,
    );

    const result = scheduleCard(toEngineCard(cardRow), rating, reviewedAtMs, DEFAULT_SRS);

    // CLAUDE.md §5: append the review, THEN derive the card. One transaction.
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
        dueAfter: new Date(result.card.due).toISOString(),
        elapsedMs: req.elapsedMs,
        exerciseId: row.id,
        sessionId,
        reviewedAt,
        idempotencyKey,
      },
      {
        state: result.card.state,
        stability: result.card.stability,
        difficulty: result.card.difficulty,
        dueAt: new Date(result.card.due).toISOString(),
        lastReviewAt: reviewedAt,
        reps: result.card.reps,
        lapses: result.card.lapses,
        elapsedDays: result.card.elapsedDays,
        scheduledDays: result.card.scheduledDays,
        maturedNow: result.maturedNow,
      },
    );

    await bumpSessionCounters(this.db, sessionId, {
      correct: correct ? 1 : 0,
      heartsLost: 0,
    });

    return parseOwnResponse(SubmitAnswerResponse, {
      correct,
      matchKind: correct ? 'exact' : 'wrong',
      // `05 §4.4`: revealed only once the learner can no longer earn the item.
      ...(correct ? {} : { expected: key.correct }),
      explanationId: null,
      autoOpenExplanation: false,
      hearts: { hearts: null, max: 5, nextRefillAt: null, enabled: false },
      // The combo ramp (`07 §9.1`) needs session-wide state that lands with T-026.
      comboMultiplier: 1,
      srsUpdate: {
        cardId: cardRow.id,
        stability: result.card.stability,
        difficulty: result.card.difficulty,
        due: new Date(result.card.due).toISOString(),
        state: result.card.state,
        scheduledDays: result.card.scheduledDays,
        maturedNow: result.maturedNow,
      },
      // Within-session difficulty shifts arrive with the selector (`07 §5.4`).
      tierShift: 0,
    });
  }

  /** The learner's copy of an item. The answer key never leaves the server. */
  private toQueueItem(row: ExerciseRow, position: number): QueueItem {
    const payload = row.payload as Record<string, unknown>;
    const exercise = {
      ...payload,
      id: row.id,
      type: row.type,
      ...(row.irtDifficulty !== null ? { irtDifficulty: row.irtDifficulty } : {}),
      ...(row.irtDiscrimination !== null ? { irtDiscrimination: row.irtDiscrimination } : {}),
      ...(row.medianElapsedMs !== null ? { medianElapsedMs: row.medianElapsedMs } : {}),
    } as Exercise;

    return {
      itemId: row.id,
      exercise,
      source: 'new',
      srsCardId: null,
      position,
    };
  }
}

/**
 * Validates what the server is about to send against the contract.
 *
 * The parse is worth keeping — it catches content that does not match
 * `packages/schemas`, which is exactly the defect class a seed or a bad authoring
 * payload produces. But a failure here is OUR bug, not the caller's, so it must not
 * come back as a 422 pointing at a request field the client got right. `INTERNAL`
 * keeps the detail in the log and tells the client the truth.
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

/** `05 §4.4`: a session the client never completed should not stay open forever. */
const SESSION_TTL_MS = 6 * 60 * 60 * 1000;

/**
 * `07 §12.6`: client-reported time is capped server-side. Ten minutes on one tap
 * item is already far past any real answer, and an uncapped value feeds the rating.
 */
const MAX_TRUSTED_ELAPSED_MS = 600_000;

/** Exact option match — `02 §5.2` scores `mcq_text` as exact. */
function gradeMcq(req: SubmitAnswerRequest, expected: string | readonly string[]): boolean {
  if (req.answer.kind !== 'option') return false;
  const accepted = typeof expected === 'string' ? [expected] : expected;
  return accepted.includes(req.answer.optionId);
}

/**
 * A stored row becomes an engine card.
 *
 * **`learningSteps` is lost here, and that is DBQ4** (`06 §17`): `srs_cards` has no
 * column for FSRS-6's position in the learning-steps sequence, so a card reloaded
 * from the database restarts at step 0 and never graduates out of `learning`. One
 * answer in one session does not expose it; T-026 does. The migration is written and
 * waiting for a decision in `0004_srs_learning_steps.sql.proposed`.
 */
function toEngineCard(row: CardRow): Card {
  if (row.state === 'new' || row.stability === null || row.difficulty === null) {
    return newCard(row.dueAt !== null ? Date.parse(row.dueAt) : Date.now());
  }
  return {
    state: row.state,
    stability: row.stability,
    difficulty: row.difficulty,
    due: row.dueAt !== null ? Date.parse(row.dueAt) : Date.now(),
    lastReviewAt: row.lastReviewAt !== null ? Date.parse(row.lastReviewAt) : null,
    reps: row.reps,
    lapses: row.lapses,
    elapsedDays: row.elapsedDays ?? 0,
    scheduledDays: row.scheduledDays ?? 0,
    learningSteps: 0,
    maturedAt: row.maturedAt !== null ? Date.parse(row.maturedAt) : null,
  };
}
