import {
  DEFAULT_SRS,
  expectedOf,
  expectedPairsOf,
  gradeAnswer,
  isProductionAnswer,
  isServerGraded,
  type GradableAnswer,
  type MatchResult,
  applyWrongAttempt,
  buildLessonQueue,
  buildReviewQueue,
  cardTargetOf,
  completeLesson,
  currentHearts,
  dailyGoalXp,
  deriveRating,
  explainDecision,
  heartsEnabled,
  localDate,
  mistakeStep,
  nextRefillAt,
  offlinePlayFloor,
  newCard,
  reviewSlotCount,
  scheduleCard,
  speciesForOrdinal,
  spendHeart,
  tallyAnswers,
  thresholds,
  wholeDaysElapsed,
  type Card,
  type Clock,
  type HeartsState as EngineHearts,
  type Interleavable,
  type LessonCompletion,
  type SessionSummary,
  type StreakState as EngineStreak,
  checkpointGpDue,
  checkpointOutcome,
  repairLessons,
  type CheckpointAnswer,
  type CheckpointOutcome,
} from '@boro/learning-engine';
import {
  AUDIO_EXERCISE_TYPES,
  CompleteSessionResponse,
  CreateSessionResponse,
  Explanation,
  ExplanationExample,
  ExerciseAnswerKey,
  PRODUCTION_EXERCISE_TYPES,
  SPEAKING_EXERCISE_TYPES,
  SubmitAnswerResponse,
  type CompleteSessionRequest,
  type CreateSessionRequest,
  type ExplanationExample as ExplanationExampleValue,
  type Exercise,
  type QueueItem,
  type SubmitAnswerRequest,
  OfflineSessionCreated,
  type OfflineSessionCreate,
} from '@boro/schemas';
import {
  bumpSessionCounters,
  completeLessonSession,
  countSessionWrongs,
  findCardIdsForSenses,
  findSessionByIdempotencyKey,
  createLessonSession,
  findLessonVersion,
  insertOfflineSession,
  findOfflinePlayRecord,
  ensureHeartsState,
  findLiveLesson,
  findOpenSession,
  findOrCreateCard,
  listExercisesByIds,
  listLessonExercises,
  listServableSkillExplanations,
  listSessionRatings,
  loadLiveExplanation,
  recordReview,
  saveHeartsState,
  type CardRow,
  type CompletionState,
  type CompletionWrites,
  type Database,
  type ExerciseRow,
  type HeartsRow,
  type LessonRow,
  type MistakeWrite,
  type SessionRow,
  type StreakRow,
} from '@boro/db';
import { Logger } from '@nestjs/common';
import { AppError, NotFoundError } from '../../common/errors/app-error.js';
import { ZodError, type ZodType } from 'zod';
import { loadServableDue } from '../review/servable-due.js';
import type { AchievementsService } from '../achievements/achievements.service.js';
import { unlockAfterReward } from '../achievements/unlock.js';
import { CLIENT_RENDERED_TYPES } from './clientTypes.js';
import { withGapLength } from './gapLength.js';
import { clientInstant, clientInstantIso } from '../../common/time/client-time.js';

/**
 * Exercise types a lesson may serve: graded by the engine AND rendered by the app. A
 * due card whose chosen exercise is not in this list is left out of the queue — an
 * item the phone cannot draw or the server cannot score would block `complete`.
 */
const LESSON_GRADABLE_TYPES: readonly string[] = CLIENT_RENDERED_TYPES;

const explanationLog = new Logger('explanations');

/**
 * The lesson session — ring 2.
 *
 * It orchestrates and does no product arithmetic (CLAUDE.md §3.1). The queue, the
 * FSRS rating, hearts and the combo all come from `packages/learning-engine`. What
 * lives here is the order of operations, the transaction boundary and the DTO.
 */
export class LearnService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    /** T-039. Optional so a test can build the service without achievements. */
    private readonly achievements?: AchievementsService,
  ) {}

  async createSession(
    userId: string,
    accountCreatedAt: string,
    req: CreateSessionRequest,
    idempotencyKey: string | null = null,
  ): Promise<CreateSessionResponse> {
    // `05 §4.3`: a retried create — even after a restart wiped the in-memory replay
    // cache — returns the session it already made, never a second one.
    if (idempotencyKey !== null) {
      const existing = await findSessionByIdempotencyKey(this.db, userId, idempotencyKey);
      if (existing !== null) return this.replaySession(existing, accountCreatedAt);
    }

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

    const nowMs = this.clock.now();
    const placed = await placeQueue(this.db, userId, lesson, rows, nowMs);
    const srsInjected = placed.filter((item) => item.source === 'srs_due').length;

    const session = await createLessonSession(this.db, {
      userId,
      lessonId: lesson.id,
      lessonVersion: lesson.currentVersion,
      mode: req.mode === 'legendary' || req.mode === 'practice' ? req.mode : 'normal',
      itemCount: placed.length,
      srsInjected,
      itemIds: placed.map((item) => item.itemId),
      // AQ30, P131 (1): an online session starts when the SERVER receives it. That is
      // the floor its completion is clamped to, so a clock set back cannot move it.
      startedAt: new Date(nowMs).toISOString(),
      clientTzOffsetMinutes: req.tzOffsetMinutes,
      ...(idempotencyKey !== null ? { idempotencyKey } : {}),
    });
    // Lost a race to another create under the same key: answer with that session.
    if (session.itemIds !== null && session.itemIds.join() !== placed.map((p) => p.itemId).join()) {
      return this.replaySession(session, accountCreatedAt);
    }

    const hearts = await heartsFor(this.db, userId, accountCreatedAt, lesson.heartsEnabled, nowMs);

    return parseOwnResponse(CreateSessionResponse, {
      sessionId: session.id,
      mode: session.mode,
      items: placed.map((item, position) =>
        this.toQueueItem(item.row, position, item.source, item.srsCardId),
      ),
      hearts: hearts.dto,
      srsInjected,
      expiresAt: new Date(nowMs + SESSION_TTL_MS).toISOString(),
    });
  }

  /**
   * A session the device started offline from a downloaded pack, replayed through
   * `POST /v1/sync/batch` (T-032c, AQ31 (8)). The device chose the id, so the answers
   * it queued after it can name it.
   *
   * `05 §8.3`: progress is never rejected for content drift, so ANY published version
   * of the lesson is accepted — but only with exactly that version's items, in order.
   * The server still decides what a session may contain (I8); it just checks the
   * device's copy of it instead of building a fresh queue.
   */
  async createOfflineSession(
    userId: string,
    sessionId: string,
    req: OfflineSessionCreate,
    idempotencyKey: string,
  ): Promise<OfflineSessionCreated> {
    const version = await findLessonVersion(this.db, req.lessonId, req.lessonVersionId);
    if (version === null) {
      throw new NotFoundError('LESSON_NOT_FOUND', {
        meta: { lessonId: req.lessonId, lessonVersionId: req.lessonVersionId },
      });
    }
    const snapshotIds = snapshotItemIds(version.payload);
    if (snapshotIds.join() !== req.itemIds.join()) {
      throw new AppError('VALIDATION_FAILED', {
        detail: 'itemIds are not the items of this lesson version',
        meta: { lessonVersionId: req.lessonVersionId },
      });
    }

    // AQ30, P131 (2): a lesson played from a pack cannot have started before this
    // learner was first served the unit's pack, nor before the version existed.
    const played = await findOfflinePlayRecord(this.db, {
      userId,
      lessonId: req.lessonId,
      lessonVersionId: req.lessonVersionId,
    });
    const floorMs =
      played === null
        ? this.clock.now()
        : offlinePlayFloor(
            {
              firstServedAtMs:
                played.packFirstServedAt === null ? null : Date.parse(played.packFirstServedAt),
              versionPublishedAtMs: Date.parse(played.versionPublishedAt),
            },
            this.clock,
          );

    const session = await insertOfflineSession(this.db, {
      id: sessionId,
      userId,
      lessonId: req.lessonId,
      lessonVersion: version.version,
      mode: 'normal',
      itemCount: snapshotIds.length,
      // Offline, the device plays the pack alone: no due reviews are mixed in.
      srsInjected: 0,
      itemIds: snapshotIds,
      startedAt: clientInstantIso(req.clientStartedAt, this.clock, 'session.start', floorMs),
      clientTzOffsetMinutes: req.tzOffsetMinutes,
      idempotencyKey,
    });
    // The id is another learner's: refuse it, and say nothing about whose.
    if (session === null || session.lessonId !== req.lessonId) {
      throw new AppError('VALIDATION_FAILED', {
        detail: 'sessionId is already in use',
        meta: { sessionId },
      });
    }
    return parseOwnResponse(OfflineSessionCreated, {
      sessionId: session.id,
      lessonVersion: version.version,
      itemCount: snapshotIds.length,
    });
  }

  async submitAnswer(
    userId: string,
    sessionId: string,
    req: SubmitAnswerRequest,
    idempotencyKey: string | null,
    accountCreatedAt: string,
    /** True when `POST /v1/sync/batch` replays an answer played offline (AQ32). */
    offlineReplay = false,
  ): Promise<SubmitAnswerResponse> {
    const session = await findOpenSession(this.db, sessionId, userId);
    if (session === null) throw new NotFoundError('SESSION_NOT_FOUND', { meta: { sessionId } });
    if (session.lessonId === null) {
      throw new AppError('SESSION_NOT_FOUND', { detail: 'session has no lesson' });
    }

    const row = await queuedExercise(this.db, session.lessonId, session.itemIds, req.itemId);
    // Refused before any write: an item this server cannot grade is never half-graded.
    assertServerGraded(row.type, req.itemId);

    // EXT-1: refuse before hearts, grading or any write when there is nothing to remember.
    const target = cardTargetOf({ senseId: row.senseId, skillId: row.skillId });
    if (target === null) {
      throw new AppError('EXERCISE_TARGET_MISSING', { meta: { exerciseId: row.id } });
    }

    const reviewedAtMs = this.clock.now();
    const reviewedAt = new Date(reviewedAtMs).toISOString();
    const lesson = await findLiveLesson(this.db, session.lessonId);
    const hearts = await heartsFor(
      this.db,
      userId,
      accountCreatedAt,
      lesson?.heartsEnabled ?? false,
      reviewedAtMs,
    );
    // `02 §5.4`: with hearts on and none left, refuse before any write. A replay
    // that already recorded the review fails on `srs_reviews_idem` before a second
    // heart can be spent, because the spend is after `recordReview`.
    // An answer played OFFLINE is never refused for hearts (founder decision AQ32,
    // `24 §5` P145): the learner already played it, and refusing would quarantine the
    // learning. It still spends a heart below, down to 0 and never below.
    const heartsAtStart = hearts.enabled ? currentHearts(hearts.state, reviewedAtMs) : null;
    if (heartsAtStart === 0 && !offlineReplay) {
      throw new AppError('OUT_OF_HEARTS', { meta: { sessionId } });
    }

    const graded = gradeItem(row, req);
    const correct = graded.result.ok;

    const rating = deriveRating(
      {
        correct,
        attemptNo: req.attemptNo,
        usedHint: req.usedHint,
        usedExplain: req.usedExplain,
        // Server-side clamp: `07 §12.6` — client timing is advisory, never trusted.
        elapsedMs: Math.min(req.elapsedMs, MAX_TRUSTED_ELAPSED_MS),
        // `07 §2.2`: only a produced answer (typed) may earn EASY; a tap never does.
        productionType: graded.production,
      },
      thresholds({ type: row.type, medianElapsedMs: row.medianElapsedMs }),
    );

    // I3: one memory engine. A review item and a new item both write this store.
    const cardRow = await findOrCreateCard(
      this.db,
      {
        userId,
        targetType: target.targetType,
        wordSenseId: target.targetType === 'word_sense' ? target.wordSenseId : null,
        skillId: target.targetType === 'skill' ? target.skillId : null,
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
      mistakeWrite(row, req, correct, graded.expected, reviewedAtMs, graded.expectedPairs),
    );

    let heartsState = hearts.state;
    let heartsLost = 0;
    // `lessons.hearts_enabled` is part of the gate: a lesson that turned hearts off
    // does not spend one, even when the account is past the grace period.
    // At 0 there is nothing to spend: no write, so the refill clock keeps running.
    if (!correct && hearts.enabled && heartsAtStart !== 0) {
      const loss = applyWrongAttempt(
        heartsState,
        reviewedAtMs,
        req.attemptNo,
        { accountAgeDays: hearts.accountAgeDays, surface: 'lesson' },
        'wrong',
      );
      if (loss.lost) {
        const spent = spendHeart(heartsState, reviewedAtMs);
        await saveHeartsState(this.db, userId, {
          hearts: spent.hearts,
          lastRefillAt: new Date(spent.lastRefillAtMs).toISOString(),
          unlimitedUntil:
            spent.unlimitedUntilMs === null ? null : new Date(spent.unlimitedUntilMs).toISOString(),
        });
        heartsState = spent;
        heartsLost = 1;
      }
    }

    await bumpSessionCounters(this.db, sessionId, {
      correct: correct ? 1 : 0,
      heartsLost,
    });

    const recorded = await listSessionRatings(this.db, userId, sessionId);
    const tally = tallyAnswers(recorded.map((entry) => ({ correct: entry.rating > FSRS_AGAIN })));
    // Counts include the review just appended. A replay does not recompute: the
    // idempotency store returns this body (`05 §4.3`).
    // TODO(spec): `02 §5.3` also injects an easier practice item on the second
    // wrong of an item. Not this task — only the sheet is chosen here.
    const explanation = await explanationForAnswer(this.db, {
      userId,
      sessionId,
      startedAt: session.startedAt,
      exerciseId: row.id,
      skillId: row.skillId,
      correct,
    });

    return parseOwnResponse(SubmitAnswerResponse, {
      correct,
      matchKind: graded.result.kind,
      // `05 §4.4`: revealed only once the learner can no longer earn the item.
      ...missedReveal(graded),
      explanationId: explanation.explanationId,
      autoOpenExplanation: explanation.autoOpenExplanation,
      hearts: heartsDto(hearts.enabled, heartsState, reviewedAtMs),
      comboMultiplier: tally.currentComboMultiplier,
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
    // A completion cannot be in the future (P39), more than `C.time.maxClientLagDays`
    // in the past, or before its session started as the server recorded it (AQ30,
    // P131): it is clamped into that window, never refused. An offline one arriving
    // late keeps the moment the learner finished, so it lands on the day they earned
    // it. A session that is gone or done fails in the claim below, whatever the time.
    const open = await findOpenSession(this.db, sessionId, userId);
    const completedAtMs = clientInstant(
      req.clientCompletedAt,
      this.clock,
      'session.complete',
      open === null ? null : Date.parse(open.startedAt),
    );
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
        const checkpoint = scoreCheckpoint(state);
        const result = completeLesson({
          checkpointPassedFirstTime:
            checkpoint !== null &&
            checkpointGpDue(checkpoint, state.checkpoint?.paidBefore ?? false),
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
        decided = { result, state, checkpoint };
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
    const { result, state, checkpoint } = done;
    const s = result.streak;

    const unlockedNow = await unlockAfterReward(
      this.achievements,
      userId,
      new Date(completedAtMs).toISOString(),
      req.tzOffsetMinutes,
    );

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
      // P45: quest progress is read from `GET /v1/quests/today`.
      questProgress: [],
      achievementsUnlocked: unlockedNow,
      dailyGoal: {
        targetXp: result.goal.targetXp,
        earnedXp: result.goal.earnedXp,
        met: result.goal.met,
      },
      nextSuggestion: {
        kind: result.nextSuggestion,
        lessonId: result.nextSuggestion === 'lesson' ? outcome.nextLessonId : null,
      },
      checkpoint:
        checkpoint === null
          ? null
          : {
              scorePercent: checkpoint.scorePercent,
              passed: checkpoint.passed,
              repairLessonIds: repairLessons(checkpoint, state.checkpoint?.candidates ?? []),
            },
    });
  }

  /**
   * `GET /v1/learn/explanations/{id}` (AQ28). Draft, missing, and a rule that is
   * not in both locales are the same 404 — whether an unpublished sheet exists
   * is not a learner's business. An invalid example is dropped, never a 500.
   */
  async getExplanation(id: string): Promise<Explanation> {
    const row = await loadLiveExplanation(this.db, id);
    const rule = bothLocales(row?.rule);
    if (row === null || rule === null) {
      throw new NotFoundError('EXPLANATION_NOT_FOUND', { meta: { explanationId: id } });
    }
    return parseOwnResponse(Explanation, {
      id: row.id,
      skillId: row.skillId,
      tier: row.tier,
      rule,
      examples: acceptedExamples(row.examples, row.id),
      bdErrorWarning: bothLocales(row.warning),
    });
  }

  /**
   * The response for a session that already exists, rebuilt from its stored queue
   * (`item_ids`, DBQ9). Hearts are read fresh: they belong to the learner, not the
   * session. A review item's card is the learner's card for that exercise's sense.
   */
  private async replaySession(
    session: SessionRow,
    accountCreatedAt: string,
  ): Promise<CreateSessionResponse> {
    const nowMs = this.clock.now();
    const lessonId = session.lessonId;
    if (lessonId === null) throw new AppError('INTERNAL', { detail: 'session has no lesson' });
    const lesson = await findLiveLesson(this.db, lessonId);
    const lessonRows = await listLessonExercises(this.db, lessonId);
    const lessonIds = new Set(lessonRows.map((r) => r.id));
    const ids = session.itemIds ?? lessonRows.map((r) => r.id);
    const rows = await listExercisesByIds(this.db, ids);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const cards = await findCardIdsForSenses(
      this.db,
      session.userId,
      rows.flatMap((r) => (r.senseId !== null && !lessonIds.has(r.id) ? [r.senseId] : [])),
    );
    const hearts = await heartsFor(
      this.db,
      session.userId,
      accountCreatedAt,
      lesson?.heartsEnabled ?? false,
      nowMs,
    );

    const items = ids.flatMap((id, position) => {
      const row = byId.get(id);
      if (row === undefined) return [];
      const review = !lessonIds.has(id);
      return [
        this.toQueueItem(
          row,
          position,
          review ? 'srs_due' : 'new',
          review && row.senseId !== null ? (cards.get(row.senseId) ?? null) : null,
        ),
      ];
    });
    return parseOwnResponse(CreateSessionResponse, {
      sessionId: session.id,
      mode: session.mode,
      items,
      hearts: hearts.dto,
      srsInjected: session.srsInjected,
      expiresAt: new Date(Date.parse(session.startedAt) + SESSION_TTL_MS).toISOString(),
    });
  }

  /** The learner's copy of an item. The answer key never leaves the server. */
  private toQueueItem(
    row: QueueExercise,
    position: number,
    source: 'new' | 'srs_due',
    srsCardId: string | null,
  ): QueueItem {
    const payload = row.payload as Record<string, unknown>;
    const exercise = withGapLength(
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

    return {
      itemId: row.id,
      exercise,
      source,
      srsCardId,
      position,
    };
  }
}

interface QueueExercise {
  readonly id: string;
  readonly type: string;
  readonly payload: unknown;
  readonly answerLength: number | null;
  readonly skillId: string | null;
  readonly irtDifficulty: number | null;
  readonly irtDiscrimination: number | null;
  readonly medianElapsedMs: number | null;
}

interface PlacedItem {
  readonly itemId: string;
  readonly source: 'new' | 'srs_due';
  readonly srsCardId: string | null;
  readonly row: QueueExercise;
}

/**
 * Lesson items, in authored order, with due reviews spread through the gaps.
 *
 * The review target, the servable filter and the cap are the same decisions the
 * review queue makes. A card is skipped when its chosen exercise is already a
 * lesson item, or when that exercise is a type this server cannot grade yet.
 */
async function placeQueue(
  db: Database,
  userId: string,
  lesson: LessonRow,
  rows: readonly ExerciseRow[],
  nowMs: number,
): Promise<PlacedItem[]> {
  const lessonItems: PlacedItem[] = rows.map((row) => ({
    itemId: row.id,
    source: 'new',
    srsCardId: null,
    row,
  }));

  const reviewItems: PlacedItem[] = [];
  const target = reviewSlotCount(rows.length, lesson.newItemRatio);
  if (target > 0) {
    const lessonIds = new Set(rows.map((row) => row.id));
    const servable = await loadServableDue(db, userId, new Date(nowMs).toISOString());
    const injectable = servable.filter(
      (item) =>
        LESSON_GRADABLE_TYPES.includes(item.exercise.type) && !lessonIds.has(item.exercise.id),
    );
    const queued = buildReviewQueue(
      injectable.map((item) => item.due),
      nowMs,
      { limit: target },
    );
    const byDue = new Map(injectable.map((item) => [item.due, item]));
    for (const due of queued.cards) {
      const item = byDue.get(due);
      if (item === undefined) {
        throw new AppError('INTERNAL', { detail: 'lesson queue lost a review card' });
      }
      reviewItems.push({
        itemId: item.exercise.id,
        source: 'srs_due',
        srsCardId: item.row.id,
        row: item.exercise,
      });
    }
  }

  const byId = new Map<string, PlacedItem>();
  for (const item of [...lessonItems, ...reviewItems]) byId.set(item.itemId, item);
  const ordered = buildLessonQueue(
    lessonItems.map(toInterleavable),
    reviewItems.map(toInterleavable),
  );
  const placed: PlacedItem[] = [];
  for (const entry of ordered) {
    const item = byId.get(entry.itemId);
    if (item === undefined) throw new AppError('INTERNAL', { detail: 'lesson queue lost an item' });
    placed.push(item);
  }
  return placed;
}

function toInterleavable(item: PlacedItem): Interleavable {
  return {
    itemId: item.itemId,
    type: item.row.type,
    skillId: item.row.skillId,
    isAudio: (AUDIO_EXERCISE_TYPES as readonly string[]).includes(item.row.type),
    isProduction: (PRODUCTION_EXERCISE_TYPES as readonly string[]).includes(item.row.type),
    isSpeaking: (SPEAKING_EXERCISE_TYPES as readonly string[]).includes(item.row.type),
    source: item.source,
  };
}

/**
 * The exercise behind a queued item.
 *
 * `item_ids` null is a session created before migration 0009: the queue was the
 * lesson's own exercises, and it still is. Anything else must be one of the ids
 * stored at create — a review exercise lives outside the lesson, so the lesson
 * list alone cannot see it.
 */
async function queuedExercise(
  db: Database,
  lessonId: string,
  itemIds: readonly string[] | null,
  itemId: string,
): Promise<ExerciseRow> {
  if (itemIds === null) {
    const rows = await listLessonExercises(db, lessonId);
    const row = rows.find((candidate) => candidate.id === itemId);
    if (row === undefined) {
      throw new AppError('SESSION_ITEM_NOT_IN_QUEUE', { meta: { itemId } });
    }
    return row;
  }
  if (!itemIds.includes(itemId)) {
    throw new AppError('SESSION_ITEM_NOT_IN_QUEUE', { meta: { itemId } });
  }
  const found = await listExercisesByIds(db, [itemId]);
  const row = found[0];
  if (row === undefined) {
    throw new AppError('SESSION_ITEM_NOT_IN_QUEUE', { meta: { itemId } });
  }
  return row;
}

interface HeartsView {
  readonly enabled: boolean;
  readonly accountAgeDays: number;
  readonly state: EngineHearts;
  readonly dto: {
    readonly hearts: number | null;
    readonly max: 5;
    readonly nextRefillAt: string | null;
    readonly enabled: boolean;
  };
}

async function heartsFor(
  db: Database,
  userId: string,
  accountCreatedAt: string,
  lessonHeartsEnabled: boolean,
  nowMs: number,
): Promise<HeartsView> {
  const accountAgeDays = wholeDaysElapsed(Date.parse(accountCreatedAt), nowMs);
  const enabled = lessonHeartsEnabled && heartsEnabled({ accountAgeDays, surface: 'lesson' });
  const row = await ensureHeartsState(db, userId, new Date(nowMs).toISOString());
  const state = toEngineHearts(row);
  return { enabled, accountAgeDays, state, dto: heartsDto(enabled, state, nowMs) };
}

function heartsDto(enabled: boolean, state: EngineHearts, nowMs: number): HeartsView['dto'] {
  const next = enabled ? nextRefillAt(state, nowMs) : null;
  return {
    hearts: enabled ? currentHearts(state, nowMs) : null,
    max: 5,
    nextRefillAt: next === null ? null : new Date(next).toISOString(),
    enabled,
  };
}

function toEngineHearts(row: HeartsRow): EngineHearts {
  return {
    hearts: row.hearts,
    lastRefillAtMs: Date.parse(row.lastRefillAt),
    unlimitedUntilMs: row.unlimitedUntil === null ? null : Date.parse(row.unlimitedUntil),
  };
}

/**
 * Which explanation an answer carries (AQ28).
 *
 * No live tier 1 that GET would return → both fields off. Otherwise `explanationId`
 * is tier 1, so the button can open it, unless this answer auto-opens the simpler
 * sheet — then the id is tier 2, because that is the sheet the client opens.
 * Counts are read after the review is appended, so they include this answer.
 */
async function explanationForAnswer(
  db: Database,
  args: {
    readonly userId: string;
    readonly sessionId: string;
    readonly startedAt: string;
    readonly exerciseId: string;
    readonly skillId: string | null;
    readonly correct: boolean;
  },
): Promise<{ readonly explanationId: string | null; readonly autoOpenExplanation: boolean }> {
  if (args.skillId === null) {
    return { explanationId: null, autoOpenExplanation: false };
  }
  const tiers = await listServableSkillExplanations(db, args.skillId);
  const tier1 = tiers.find((tier) => tier.tier === 1);
  if (tier1 === undefined) {
    return { explanationId: null, autoOpenExplanation: false };
  }
  const tier2 = tiers.find((tier) => tier.tier === 2);
  if (args.correct) {
    return { explanationId: tier1.id, autoOpenExplanation: false };
  }
  const counts = await countSessionWrongs(db, {
    userId: args.userId,
    sessionId: args.sessionId,
    startedAt: args.startedAt,
    exerciseId: args.exerciseId,
    skillId: args.skillId,
  });
  const decision = explainDecision({
    correct: false,
    wrongOnThisItemInSession: counts.wrongOnItem,
    wrongOnThisSkillInSession: counts.wrongOnSkill,
    hasTier1: true,
    hasTier2: tier2 !== undefined,
  });
  if (decision.autoOpen && decision.tier === 2 && tier2 !== undefined) {
    return { explanationId: tier2.id, autoOpenExplanation: true };
  }
  return { explanationId: tier1.id, autoOpenExplanation: decision.autoOpen };
}

/** Both languages, or null. An empty string is not a translation (I1). */
function bothLocales(
  text: { readonly bn?: string; readonly en?: string } | undefined,
): { bn: string; en: string } | null {
  if (text?.bn === undefined || text.bn.length === 0) return null;
  if (text.en === undefined || text.en.length === 0) return null;
  return { bn: text.bn, en: text.en };
}

/**
 * `examples` jsonb is `[{ en, bn }]`. Anything else is dropped and logged.
 * A bad entry must not 500 the sheet (AQ28).
 */
function acceptedExamples(raw: unknown, explanationId: string): ExplanationExampleValue[] {
  if (!Array.isArray(raw)) {
    explanationLog.warn({ explanationId }, 'explanation examples is not an array; dropping');
    return [];
  }
  const kept: ExplanationExampleValue[] = [];
  for (const entry of raw) {
    const parsed = ExplanationExample.safeParse(entry);
    if (parsed.success) kept.push(parsed.data);
    else explanationLog.warn({ explanationId }, 'dropping an invalid explanation example');
  }
  return kept;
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
  readonly checkpoint: CheckpointOutcome | null;
}

/**
 * GQ25: a checkpoint is scored on FIRST attempts — the first recorded answer for each
 * of its own items in this session. Injected reviews are not checkpoint items.
 */
function scoreCheckpoint(state: CompletionState): CheckpointOutcome | null {
  if (state.checkpoint === null) return null;
  const seen = new Set<string>();
  const firsts: CheckpointAnswer[] = [];
  for (const a of state.answers) {
    if (a.exerciseId === null || seen.has(a.exerciseId)) continue;
    seen.add(a.exerciseId);
    firsts.push({ itemId: a.exerciseId, attemptNo: 1, correct: a.rating > FSRS_AGAIN });
  }
  return checkpointOutcome(state.checkpoint.itemIds, firsts);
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

/**
 * `03 RV-2` (P58): what one graded answer writes to the Mistake Ledger — the one path
 * for a lesson answer and a review grade (I3). The day is the learner's, from the
 * offset sent with this answer (CLAUDE.md §5); the rule is the engine's.
 */
export function mistakeWrite(
  item: { readonly id: string; readonly skillId: string | null; readonly wordId: string | null },
  req: { readonly answer: unknown; readonly tzOffsetMinutes: number },
  correct: boolean,
  expected: string | readonly string[],
  atMs: number,
  expectedPairs?: Readonly<Record<string, string>>,
): MistakeWrite {
  const today = localDate(atMs, req.tzOffsetMinutes);
  // The given answer for pairs is `{ kind: 'pairs', pairs }`. Storing the key the
  // same way lets `mistake-display` render both sides ("fish – মাছ, …"). A key
  // with no pairs keeps `expected`, so an old `[]` row is untouched (P71).
  const correctAnswer =
    expectedPairs !== undefined
      ? { kind: 'pairs' as const, pairs: { ...expectedPairs } }
      : expected;
  return {
    exerciseId: item.id,
    skillId: item.skillId,
    wordId: item.wordId,
    givenAnswer: req.answer,
    correctAnswer,
    localDate: today,
    at: new Date(atMs).toISOString(),
    decide: (prev) => mistakeStep(prev, correct, today),
  };
}

/** Refuses, before any write, a type `gradeAnswer` does not grade (T-027 / T-028 add more). */
export function assertServerGraded(type: string, itemId: string): void {
  if (!isServerGraded(type)) {
    throw new AppError('EXERCISE_TYPE_UNSUPPORTED', { meta: { itemId, type } });
  }
}

/**
 * Grades one answer with the engine (`07 §3.2`) — the one path for a lesson answer and
 * a review grade. `production` is whether the answer can earn `EASY` (`07 §2.2`).
 */
export function gradeItem(
  row: {
    readonly id: string;
    readonly type: string;
    readonly payload: unknown;
    readonly answerKey: unknown;
  },
  req: { readonly itemId: string; readonly answer: GradableAnswer },
): {
  result: MatchResult;
  expected: string | readonly string[];
  expectedPairs?: Readonly<Record<string, string>>;
  production: boolean;
} {
  const key = ExerciseAnswerKey.parse(row.answerKey);
  const payload = (row.payload ?? {}) as { chips?: { id: string; text: string }[] };
  const item = { type: row.type, ...(payload.chips !== undefined ? { chips: payload.chips } : {}) };
  const result = gradeAnswer(item, req.answer, key);
  if (result === null) {
    throw new AppError('EXERCISE_TYPE_UNSUPPORTED', {
      meta: { itemId: req.itemId, type: row.type },
    });
  }
  const pairs = expectedPairsOf(key);
  return {
    result,
    expected: expectedOf(key),
    ...(pairs !== undefined ? { expectedPairs: pairs } : {}),
    production: isProductionAnswer(item, req.answer, PRODUCTION_EXERCISE_TYPES),
  };
}

/**
 * Fields a miss may reveal. A right answer omits both: the learner can still
 * earn the item (`05 §4.4`). `expectedPairs` is only present when the key has pairs.
 */
export function missedReveal(graded: {
  readonly result: { readonly ok: boolean };
  readonly expected: string | readonly string[];
  readonly expectedPairs?: Readonly<Record<string, string>>;
}): { expected?: string | readonly string[]; expectedPairs?: Record<string, string> } {
  if (graded.result.ok) return {};
  const pairs = graded.expectedPairs;
  return {
    expected: graded.expected,
    ...(pairs !== undefined ? { expectedPairs: { ...pairs } } : {}),
  };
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

/** A lesson version's exercise ids, in the order its snapshot froze them (the pack's). */
function snapshotItemIds(payload: unknown): string[] {
  const exercises = (payload as { exercises?: readonly { id?: unknown }[] } | null)?.exercises;
  return (exercises ?? []).flatMap((e) => (typeof e.id === 'string' ? [e.id] : []));
}
