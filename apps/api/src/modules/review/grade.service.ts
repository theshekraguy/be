import {
  DEFAULT_SRS,
  dailyGoalXp,
  deriveRating,
  localDate,
  reviewReward,
  scheduleCard,
  slotLateReview,
  speciesForOrdinal,
  thresholds,
  type Card,
  type Clock,
  type LoggedReview,
  type Rating,
  type ReviewReward,
  type ScheduleResult,
} from '@boro/learning-engine';
import { GradeCardResponse, type GradeCardRequest } from '@boro/schemas';
import {
  findLearnerCard,
  findLiveExercise,
  gradeReviewCard,
  loadCardReviewLog,
  type Database,
  type RewardWrites,
} from '@boro/db';
import { AppError, NotFoundError } from '../../common/errors/app-error.js';
import {
  MAX_TRUSTED_ELAPSED_MS,
  assertServerGraded,
  gradeItem,
  missedReveal,
  mistakeWrite,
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
    // `05 §8.3`: a review done before the card's latest one (an offline grade synced
    // after an online one) is slotted into the log, not applied on top (T-032b).
    const late =
      card.lastReviewAt !== null && atMs < Date.parse(card.lastReviewAt)
        ? await this.replayableLog(userId, cardId, card.reps)
        : null;
    if (
      late === null &&
      (card.state === 'new' || card.dueAt === null || Date.parse(card.dueAt) > atMs)
    ) {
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
    assertServerGraded(exercise.type, req.itemId);

    const graded = gradeItem(exercise, req);
    const correct = graded.result.ok;
    const rating = deriveRating(
      {
        correct,
        attemptNo: req.attemptNo,
        usedHint: req.usedHint,
        usedExplain: req.usedExplain,
        elapsedMs: Math.min(req.elapsedMs, MAX_TRUSTED_ELAPSED_MS),
        // `07 §2.2`: only a produced (typed) answer may earn EASY.
        productionType: graded.production,
      },
      thresholds({ type: exercise.type, medianElapsedMs: exercise.medianElapsedMs }),
    );
    const {
      review: scheduled,
      card: next,
      maturedNow,
    } = late === null
      ? onTop(scheduleCard(toEngineCard(card), rating, atMs, DEFAULT_SRS))
      : slotInto(late, rating, atMs, card.maturedAt, cardId);
    const at = new Date(atMs).toISOString();
    const today = localDate(atMs, req.tzOffsetMinutes);
    const due = new Date(next.due).toISOString();
    const lastReviewAt = new Date(next.lastReviewAt ?? atMs).toISOString();

    let reward: ReviewReward | null = null;
    await gradeReviewCard(this.db, {
      userId,
      cardId,
      localDate: today,
      tzOffsetMinutes: req.tzOffsetMinutes,
      idempotencyKey,
      mistake: mistakeWrite(exercise, req, correct, graded.expected, atMs, graded.expectedPairs),
      newTreeSpecies: speciesForOrdinal(1),
      defaultGoalXp: dailyGoalXp('regular'),
      review: {
        rating,
        stateBefore: scheduled.review.stateBefore,
        stabilityBefore: scheduled.review.stabilityBefore,
        difficultyBefore: scheduled.review.difficultyBefore,
        stabilityAfter: scheduled.card.stability,
        difficultyAfter: scheduled.card.difficulty,
        elapsedDays: scheduled.review.elapsedDays,
        scheduledDays: scheduled.card.scheduledDays,
        // What THIS review set. For a late one it differs from the card's final due.
        dueAfter: new Date(scheduled.card.due).toISOString(),
        elapsedMs: req.elapsedMs,
        exerciseId: exercise.id,
        sessionId: null,
        reviewedAt: at,
        idempotencyKey,
      },
      after: {
        state: next.state,
        stability: next.stability,
        difficulty: next.difficulty,
        dueAt: due,
        lastReviewAt,
        reps: next.reps,
        lapses: next.lapses,
        elapsedDays: next.elapsedDays,
        scheduledDays: next.scheduledDays,
        learningSteps: next.learningSteps,
        maturedNow: maturedNow,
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
      matchKind: graded.result.kind,
      ...missedReveal(graded),
      card: {
        id: card.id,
        wordSenseId: card.wordSenseId,
        skillId: card.skillId,
        direction: card.direction,
        state: next.state,
        stability: next.stability,
        difficulty: next.difficulty,
        due,
        lastReviewedAt: lastReviewAt,
        reps: next.reps,
        lapses: next.lapses,
        scheduledDays: next.scheduledDays,
        maturedAt: card.maturedAt ?? (maturedNow ? lastReviewAt : null),
        suspended: next.state === 'suspended',
      },
      srsUpdate: {
        cardId: card.id,
        stability: next.stability,
        difficulty: next.difficulty,
        due,
        state: next.state,
        scheduledDays: next.scheduledDays,
        maturedNow: maturedNow,
      },
      xpAwarded: r.xp,
      gpAwarded: r.gp.awarded,
    });
  }

  /**
   * The card's log, when it is complete enough to replay: one row per rep, each with
   * the due date it set. A card whose history predates its log (a seeded fixture)
   * is not replayable, and keeps the in-order path.
   */
  private async replayableLog(
    userId: string,
    cardId: string,
    reps: number,
  ): Promise<{ readonly createdAt: number; readonly log: LoggedReview[] } | null> {
    const found = await loadCardReviewLog(this.db, userId, cardId);
    if (found === null || found.reviews.length !== reps) return null;
    const log: LoggedReview[] = [];
    for (const r of found.reviews) {
      if (r.dueAfter === null) return null;
      log.push({
        rating: r.rating as Rating,
        reviewedAt: Date.parse(r.reviewedAt),
        sequence: r.id,
        dueAfter: Date.parse(r.dueAfter),
      });
    }
    return { createdAt: Date.parse(found.createdAt), log };
  }
}

interface Scheduled {
  /** The review being recorded: its before-state and what it set. */
  readonly review: ScheduleResult;
  /** The card after it — for a late review, the whole log replayed. */
  readonly card: Card;
  readonly maturedNow: boolean;
}

function onTop(result: ScheduleResult): Scheduled {
  return { review: result, card: result.card, maturedNow: result.maturedNow };
}

function slotInto(
  late: { readonly createdAt: number; readonly log: readonly LoggedReview[] },
  rating: Rating,
  atMs: number,
  maturedAt: string | null,
  cardId: string,
): Scheduled {
  const out = slotLateReview(
    late.createdAt,
    late.log,
    rating,
    atMs,
    maturedAt === null ? null : Date.parse(maturedAt),
    DEFAULT_SRS,
  );
  // Not due at the moment it was done, by the due date the server had set then.
  if (out.kind === 'not_due')
    throw new AppError('SRS_CARD_NOT_DUE', { meta: { cardId, late: true } });
  return { review: out.review, card: out.card, maturedNow: out.maturedNow };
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
