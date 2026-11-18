import {
  DEFAULT_SRS,
  dailyGoalXp,
  deriveRating,
  localDate,
  reviewReward,
  scheduleCard,
  speciesForOrdinal,
  thresholds,
  type Clock,
  type ReviewReward,
} from '@boro/learning-engine';
import { ExerciseAnswerKey, GradeCardResponse, type GradeCardRequest } from '@boro/schemas';
import {
  findLearnerCard,
  findLiveExercise,
  gradeReviewCard,
  type Database,
  type RewardWrites,
} from '@boro/db';
import { AppError, NotFoundError } from '../../common/errors/app-error.js';
import {
  MAX_TRUSTED_ELAPSED_MS,
  gradeMcq,
  parseOwnResponse,
  streakWrites,
  toEngineCard,
  toEngineStreak,
} from '../learn/learn.service.js';
import type { AchievementsService } from '../achievements/achievements.service.js';
import { unlockAfterReward } from '../achievements/unlock.js';

/**
 * `POST /v1/review/cards/{id}/grade` — ring 2.
 *
 * The learner answers the exercise the review queue served; the SERVER grades it and
 * derives the FSRS rating (`05 §4.4` AQ13, I8), exactly as a lesson answer is graded.
 * Then, in one transaction (`gradeReviewCard`): the review is appended, the card
 * derived, and what the engine's `reviewReward` decides is appended to the ledgers.
 */
export class GradeService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    /** T-039. Optional so a test can build the service without achievements. */
    private readonly achievements?: AchievementsService,
  ) {}

  async grade(
    userId: string,
    cardId: string,
    req: GradeCardRequest,
    idempotencyKey: string,
  ): Promise<GradeCardResponse> {
    const card = await findLearnerCard(this.db, userId, cardId);
    if (card === null) throw new NotFoundError('SRS_CARD_NOT_FOUND', { meta: { cardId } });
    if (card.state === 'suspended') {
      throw new AppError('SRS_CARD_SUSPENDED', { meta: { cardId } });
    }

    // An offline review keeps the moment it was done (P39's rule), never a future one.
    const atMs = Math.min(Date.parse(req.clientTs), this.clock.now());
    if (card.state === 'new' || card.dueAt === null || Date.parse(card.dueAt) > atMs) {
      throw new AppError('SRS_CARD_NOT_DUE', { meta: { cardId } });
    }

    const exercise = await findLiveExercise(this.db, req.itemId);
    const targetsCard =
      exercise !== null &&
      (card.wordSenseId !== null
        ? exercise.senseId === card.wordSenseId
        : exercise.skillId === card.skillId);
    if (exercise === null || !targetsCard) {
      // The item must be an exercise for THIS card, or a learner could grade any
      // card with an easy item from another.
      throw new AppError('VALIDATION_FAILED', {
        detail: 'itemId is not a live exercise for this card',
        meta: { cardId, itemId: req.itemId },
      });
    }
    if (exercise.type !== 'mcq_text') {
      // Honest refusal rather than a half-grade. T-027/T-028 add the other graders.
      throw new AppError('EXERCISE_TYPE_UNSUPPORTED', {
        meta: { itemId: req.itemId, type: exercise.type },
      });
    }

    const key = ExerciseAnswerKey.parse(exercise.answerKey);
    const correct = gradeMcq(req, key.correct);
    const rating = deriveRating(
      {
        correct,
        attemptNo: req.attemptNo,
        usedHint: req.usedHint,
        usedExplain: req.usedExplain,
        elapsedMs: Math.min(req.elapsedMs, MAX_TRUSTED_ELAPSED_MS),
        // A tap is recognition, not production: EASY is never awarded (`07 §2.2`).
        productionType: false,
      },
      thresholds({ type: exercise.type, medianElapsedMs: exercise.medianElapsedMs }),
    );
    const result = scheduleCard(toEngineCard(card), rating, atMs, DEFAULT_SRS);
    const at = new Date(atMs).toISOString();
    const today = localDate(atMs, req.tzOffsetMinutes);
    const due = new Date(result.card.due).toISOString();

    let reward: ReviewReward | null = null;
    await gradeReviewCard(this.db, {
      userId,
      cardId,
      localDate: today,
      tzOffsetMinutes: req.tzOffsetMinutes,
      idempotencyKey,
      newTreeSpecies: speciesForOrdinal(1),
      defaultGoalXp: dailyGoalXp('regular'),
      review: {
        rating,
        stateBefore: card.state,
        stabilityBefore: card.stability,
        difficultyBefore: card.difficulty,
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
      after: {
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
      decide: (day, newlyMatured) => {
        const r = reviewReward({
          correct,
          wordNewlyMatured: newlyMatured !== null,
          today,
          nowMs: atMs,
          day: day.day,
          streak: toEngineStreak(day.streak),
          onVacation: day.onVacation,
          treeGpBefore: day.tree.gp,
        });
        reward = r;
        return toRewardWrites(r, day.streak);
      },
    });

    const r = reward as ReviewReward | null;
    if (r === null) throw new AppError('INTERNAL', { detail: 'review reward was not decided' });

    await unlockAfterReward(this.achievements, userId, at, req.tzOffsetMinutes);

    return parseOwnResponse(GradeCardResponse, {
      correct,
      matchKind: correct ? 'exact' : 'wrong',
      ...(correct ? {} : { expected: key.correct }),
      card: {
        id: card.id,
        wordSenseId: card.wordSenseId,
        skillId: card.skillId,
        direction: card.direction,
        state: result.card.state,
        stability: result.card.stability,
        difficulty: result.card.difficulty,
        due,
        lastReviewedAt: at,
        reps: result.card.reps,
        lapses: result.card.lapses,
        scheduledDays: result.card.scheduledDays,
        maturedAt: card.maturedAt ?? (result.maturedNow ? at : null),
        suspended: result.card.state === 'suspended',
      },
      srsUpdate: {
        cardId: card.id,
        stability: result.card.stability,
        difficulty: result.card.difficulty,
        due,
        state: result.card.state,
        scheduledDays: result.card.scheduledDays,
        maturedNow: result.maturedNow,
      },
      xpAwarded: r.xp,
      gpAwarded: r.gp.awarded,
    });
  }
}

function toRewardWrites(r: ReviewReward, before: Parameters<typeof streakWrites>[1]): RewardWrites {
  return {
    xpRows: r.xp > 0 ? [{ source: 'review', amount: r.xp }] : [],
    xpTotal: r.xp,
    goalXp: r.goal.targetXp,
    goalMet: r.goal.met,
    streak: streakWrites(r.streak, before, r.streakExtendedNow),
    gpRows: r.gpRows,
    tree: {
      gpAfter: r.tree.gpAfter,
      stageAfter: r.tree.stageAfter,
      stagesReached: r.tree.stagesReached,
      completedNow: r.tree.completedNow,
    },
    pearlRows: r.pearls,
  };
}
