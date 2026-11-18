import {
  DEFAULT_SRS,
  completeLesson,
  dailyGoalXp,
  deriveRating,
  localDate,
  speciesForOrdinal,
  heartsEnabled,
  newCard,
  scheduleCard,
  thresholds,
  type Card,
  type Clock,
  type LessonCompletion,
  type SessionSummary,
  type StreakState as EngineStreak,
} from '@boro/learning-engine';
import {
  CompleteSessionResponse,
  CreateSessionResponse,
  ExerciseAnswerKey,
  SubmitAnswerResponse,
  type CompleteSessionRequest,
  type CreateSessionRequest,
  type Exercise,
  type QueueItem,
  type SubmitAnswerRequest,
} from '@boro/schemas';
import {
  bumpSessionCounters,
  completeLessonSession,
  createLessonSession,
  findLiveLesson,
  findOpenSession,
  findOrCreateCard,
  listLessonExercises,
  recordReview,
  type CardRow,
  type CompletionState,
  type CompletionWrites,
  type Database,
  type StreakRow,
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
        learningSteps: result.card.learningSteps,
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

  /**
   * `05 §4.4` `complete`. Everything awarded is decided by the engine from what the
   * SERVER recorded for this session (I8) — the request's `answers` summary is the
   * client's view and is not trusted for any amount. The database claims the
   * session first, so a replayed `complete` can never award twice (CLAUDE.md §5).
   */
  async completeSession(
    userId: string,
    sessionId: string,
    req: CompleteSessionRequest,
    idempotencyKey: string,
  ): Promise<CompleteSessionResponse> {
    const nowMs = this.clock.now();
    // A completion cannot be in the future. An offline one arriving late keeps the
    // moment the learner finished, so it lands on the day they earned it.
    const completedAtMs = Math.min(Date.parse(req.clientCompletedAt), nowMs);
    const today = localDate(completedAtMs, req.tzOffsetMinutes);

    let decided: Decided | null = null;
    const outcome = await completeLessonSession(this.db, {
      userId,
      sessionId,
      completedAt: new Date(completedAtMs).toISOString(),
      localDate: today,
      tzOffsetMinutes: req.tzOffsetMinutes,
      idempotencyKey,
      newTreeSpecies: speciesForOrdinal(1),
      defaultGoalXp: dailyGoalXp('regular'),
      decide: (state) => {
        if (state.itemsAnsweredCorrectly < state.session.itemCount) {
          // Thrown inside the transaction, so the session claim rolls back and the
          // learner can finish the lesson and complete it properly.
          // P37: its own code, so the client can say "finish the rest" rather than
          // a generic validation error.
          throw new AppError('SESSION_INCOMPLETE', {
            detail: 'Every item in the session must be answered correctly before it completes',
            meta: {
              sessionId,
              itemCount: state.session.itemCount,
              answeredCorrectly: state.itemsAnsweredCorrectly,
            },
          });
        }
        const result = completeLesson({
          answers: state.ratings.map((rating) => ({ correct: rating > FSRS_AGAIN })),
          mode: toXpMode(state.session.mode),
          wordsNewlyMatured: state.newlyMatured.length,
          today,
          nowMs: completedAtMs,
          day: state.day,
          streak: toEngineStreak(state.streak),
          onVacation: state.onVacation,
          treeGpBefore: state.tree.gp,
          dueReviews: state.dueReviews,
        });
        decided = { result, state };
        return toWrites(result, state.streak);
      },
    });

    if (outcome.kind === 'not_found') {
      throw new NotFoundError('SESSION_NOT_FOUND', { meta: { sessionId } });
    }
    if (outcome.kind === 'already_complete') {
      throw new AppError('SESSION_ALREADY_COMPLETE', { meta: { sessionId } });
    }
    const done = decided as Decided | null;
    if (done === null) throw new AppError('INTERNAL', { detail: 'completion was not decided' });
    const { result, state } = done;
    const s = result.streak;

    return parseOwnResponse(CompleteSessionResponse, {
      xp: result.xp,
      pearls: result.pearls.reduce((sum, p) => sum + p.amount, 0),
      streak: {
        currentLength: s.currentLength,
        longestLength: s.longestLength,
        lastActiveDate: s.lastActiveDate,
        freezesHeld: s.freezesHeld,
        frozeYesterday: s.frozeYesterday,
        repairAvailableUntil:
          s.repairAvailableUntilMs !== null
            ? new Date(s.repairAvailableUntilMs).toISOString()
            : null,
        previousLengthForRepair: s.previousLengthForRepair,
        extendedToday: s.lastActiveDate === today,
      },
      tree: {
        treeId: state.tree.id,
        gpBefore: result.tree.gpBefore,
        gpAfter: result.tree.gpAfter,
        gpAwarded: result.gp.awarded,
        gpRaw: result.gp.raw,
        capped: result.gp.capped,
        stageBefore: result.tree.stageBefore,
        stageAfter: result.tree.stageAfter,
        withinStage: result.tree.within,
        wordsAddedToJournal: state.newlyMatured.map((m) => m.wordId),
        sealed: false,
      },
      // T-038b and T-039 add these; nothing is tracked yet, so nothing progressed.
      questProgress: [],
      achievementsUnlocked: [],
      dailyGoal: {
        targetXp: result.goal.targetXp,
        earnedXp: result.goal.earnedXp,
        met: result.goal.met,
      },
      nextSuggestion: {
        kind: result.nextSuggestion,
        lessonId: result.nextSuggestion === 'lesson' ? outcome.nextLessonId : null,
      },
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
export function parseOwnResponse<T>(schema: ZodType<T>, value: unknown): T {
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

interface Decided {
  readonly result: LessonCompletion;
  readonly state: CompletionState;
}

/** `07 §2.2`: rating 1 is `AGAIN`, the only rating a wrong answer gets. */
const FSRS_AGAIN = 1;

/** `session_mode` (`06 §5`) onto the XP modes `07 §9.1` prices. Lab and journey
 *  sessions are priced as normal lessons. */
function toXpMode(mode: string): SessionSummary['mode'] {
  return mode === 'practice' || mode === 'legendary' || mode === 'review' ? mode : 'normal';
}

/**
 * The stored streak, as the engine reads it. `broken_at` and `last_repair_at` are
 * timestamps in the table and local dates in the engine; only the date is ever
 * written, as UTC midnight of that local date (`toWrites`).
 */
export function toEngineStreak(r: StreakRow): EngineStreak {
  return {
    currentLength: r.currentLength,
    longestLength: r.longestLength,
    lastActiveDate: r.lastActiveDate,
    freezesHeld: r.freezesHeld,
    frozeYesterday: r.frozeToday,
    brokenAt: r.brokenAt !== null ? r.brokenAt.slice(0, 10) : null,
    repairAvailableUntilMs:
      r.repairAvailableUntil !== null ? Date.parse(r.repairAvailableUntil) : null,
    previousLengthForRepair: r.previousLengthForRepair,
    lastFreeRepairDate: r.lastRepairAt !== null ? r.lastRepairAt.slice(0, 10) : null,
  };
}

/**
 * The engine's new streak as the `streaks` row and its `streak_events`. Shared by a
 * lesson's `complete` and a review's `grade`. `broken_at` is stored as UTC midnight of
 * the local date (`toEngineStreak` reads only the date back).
 */
export function streakWrites(
  s: EngineStreak,
  before: StreakRow,
  extendedNow: boolean,
): CompletionWrites['streak'] {
  const events: { kind: 'extended' | 'frozen' | 'broken' }[] = [];
  if (extendedNow) {
    if (s.freezesHeld < before.freezesHeld) events.push({ kind: 'frozen' });
    const broke =
      s.previousLengthForRepair !== null &&
      s.previousLengthForRepair !== before.previousLengthForRepair;
    events.push({ kind: broke ? 'broken' : 'extended' });
  }
  return {
    currentLength: s.currentLength,
    longestLength: s.longestLength,
    lastActiveDate: s.lastActiveDate,
    freezesHeld: s.freezesHeld,
    brokenAt: s.brokenAt !== null ? `${s.brokenAt}T00:00:00.000Z` : null,
    repairAvailableUntil:
      s.repairAvailableUntilMs !== null ? new Date(s.repairAvailableUntilMs).toISOString() : null,
    previousLengthForRepair: s.previousLengthForRepair,
    events,
  };
}

/** The engine's decision as rows. Classifying the streak change is all that is added. */
function toWrites(r: LessonCompletion, before: StreakRow): CompletionWrites {
  const s = r.streak;
  return {
    xpRows: r.xpRows,
    xpTotal: r.xp.total,
    goalXp: r.goal.targetXp,
    goalMet: r.goal.met,
    streak: streakWrites(s, before, r.streakExtendedNow),
    gpRows: r.gpRows,
    tree: {
      gpAfter: r.tree.gpAfter,
      stageAfter: r.tree.stageAfter,
      stagesReached: r.tree.stagesReached,
      completedNow: r.tree.completedNow,
    },
    pearlRows: r.pearls,
    maxCombo: r.tally.maxCombo,
    accuracy:
      r.tally.itemsCorrect + r.tally.mistakes === 0
        ? 0
        : r.tally.itemsCorrect / (r.tally.itemsCorrect + r.tally.mistakes),
  };
}

/** `05 §4.4`: a session the client never completed should not stay open forever. */
const SESSION_TTL_MS = 6 * 60 * 60 * 1000;

/**
 * `07 §12.6`: client-reported time is capped server-side. Ten minutes on one tap
 * item is already far past any real answer, and an uncapped value feeds the rating.
 */
export const MAX_TRUSTED_ELAPSED_MS = 600_000;

/** Exact option match — `02 §5.2` scores `mcq_text` as exact. */
export function gradeMcq(req: SubmitAnswerRequest, expected: string | readonly string[]): boolean {
  if (req.answer.kind !== 'option') return false;
  const accepted = typeof expected === 'string' ? [expected] : expected;
  return accepted.includes(req.answer.optionId);
}

/**
 * A stored row becomes an engine card.
 *
 * `learningSteps` MUST round-trip (DBQ4, `0004_srs_learning_steps.sql`): it is
 * FSRS-6's position in the learning-steps sequence, and a card reloaded at step 0
 * every time never graduates out of `learning`, never matures, and never reaches the
 * Forest. `learn.spec.ts` asserts a card graduates across two separate answers.
 */
export function toEngineCard(row: CardRow): Card {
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
    learningSteps: row.learningSteps,
    maturedAt: row.maturedAt !== null ? Date.parse(row.maturedAt) : null,
  };
}
