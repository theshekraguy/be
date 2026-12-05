import {
  C,
  PLACEMENT_ITEM_COUNT,
  gradeAnswer,
  isServerGraded,
  levelAfterPlacement,
  placeSimple,
  placementFinished,
  type Clock,
  type GradableAnswer,
  type PlacementLevel,
} from '@boro/learning-engine';
import {
  ExerciseAnswerKey,
  PlacementAnswerResponse,
  PlacementStartResponse,
  type Exercise,
  type PlacementAnswerRequest,
  type PlacementResult,
} from '@boro/schemas';
import {
  createPlacementAttempt,
  expirePlacement,
  findActivePlacement,
  findLastScoredPlacement,
  findLearnerLevel,
  findLivePlacementForm,
  finishPlacement,
  loadPlacementAttempt,
  recordPlacementAnswer,
  type Database,
  type PlacementItemRow,
} from '@boro/db';
import { AppError, ValidationError } from '../../common/errors/app-error.js';
import { parseOwnResponse } from '../learn/learn.service.js';

/**
 * Placement, v0.1 — ring 2. `20 §6.2`, `03 ON-4`, AQ19.
 *
 * Orchestration only: the stop rule, the score → level mapping and "never lower a
 * level" are the engine's (`placementFinished`, `placeSimple`, `levelAfterPlacement`).
 * The server grades every answer and writes the learner's level (I8); the client
 * never sends either.
 *
 * TODO(spec) AQ20: placement answers do NOT write `srs_reviews` yet. I3 says every
 * outcome feeds the one memory engine; whether a placement item should seed cards is
 * the founder's call, and appending reviews is irreversible while adding them later
 * is not.
 */
export class PlacementService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  /** Starts a placement, or resumes the learner's unfinished one. */
  async start(userId: string): Promise<PlacementStartResponse> {
    const now = this.clock.now();
    const last = await findLastScoredPlacement(this.db, userId);
    if (last?.scoredAt != null && now - Date.parse(last.scoredAt) < C.ability.placementRetakeMs) {
      throw new AppError('PLACEMENT_ALREADY_COMPLETE');
    }
    const form = await findLivePlacementForm(this.db, PLACEMENT_ITEM_COUNT);
    // A form item the server cannot grade would strand the test, so it is dropped.
    const servable = form?.items.filter((i) => isServerGraded(i.type)) ?? [];
    if (form === null || servable.length === 0) throw new AppError('PLACEMENT_UNAVAILABLE');

    let attempt = await findActivePlacement(this.db, userId, form.examId);
    if (attempt !== null && Date.parse(attempt.expiresAt) <= now) {
      await expirePlacement(this.db, attempt.id);
      attempt = null;
    }
    attempt ??= await createPlacementAttempt(this.db, {
      userId,
      examId: form.examId,
      exerciseIds: servable.map((i) => i.exerciseId),
      expiresAt: new Date(now + C.ability.placementAttemptTtlMs).toISOString(),
    });

    const { items } = await this.load(userId, attempt.id);
    return parseOwnResponse(PlacementStartResponse, {
      attemptId: attempt.id,
      items: items.map((row) => ({
        ordinal: row.ordinal,
        itemId: row.exerciseId,
        exercise: toClientExercise(row),
      })),
      answeredOrdinals: items.filter((r) => r.answeredAt !== null).map((r) => r.ordinal),
      expiresAt: new Date(attempt.expiresAt).toISOString(),
    });
  }

  /**
   * Grades one answer. Items are answered in form order, because the early stop is
   * defined on that order. A replayed answer to an item already answered changes
   * nothing and returns the attempt's current state, so a retry after a dropped
   * response is safe.
   */
  async answer(
    userId: string,
    attemptId: string,
    req: PlacementAnswerRequest,
  ): Promise<PlacementAnswerResponse> {
    const now = this.clock.now();
    const { attempt, items } = await this.load(userId, attemptId);

    if (attempt.status === 'scored') return respond(items, true);
    if (attempt.status !== 'in_progress') throw new AppError('PLACEMENT_NOT_STARTED');
    if (Date.parse(attempt.expiresAt) <= now) {
      await expirePlacement(this.db, attempt.id);
      throw new AppError('PLACEMENT_NOT_STARTED');
    }

    const item = items.find((r) => r.exerciseId === req.itemId);
    if (item === undefined) {
      throw new ValidationError([{ path: 'itemId', code: 'not_in_attempt' }]);
    }
    if (item.answeredAt !== null) return respond(items, false);
    const next = items.find((r) => r.answeredAt === null);
    if (next?.exerciseId !== item.exerciseId) {
      throw new ValidationError([{ path: 'itemId', code: 'out_of_order' }]);
    }

    // A tapped gap answers with a chip id; its text is what the key holds (as in a lesson).
    const chips = (item.payload as { chips?: { id: string; text: string }[] } | null)?.chips;
    const graded = gradeAnswer(
      { type: item.type, ...(chips !== undefined ? { chips } : {}) },
      req.answer as GradableAnswer,
      ExerciseAnswerKey.parse(item.answerKey),
    );
    if (graded === null) {
      throw new AppError('EXERCISE_TYPE_UNSUPPORTED', {
        meta: { itemId: item.exerciseId, type: item.type },
      });
    }
    const at = new Date(now).toISOString();
    const recorded = await recordPlacementAnswer(this.db, {
      attemptId,
      ordinal: item.ordinal,
      answer: req.answer,
      correct: graded.ok,
      elapsedMs: req.elapsedMs,
      at,
    });
    // Lost a race with a duplicate of this answer: report what the winner stored.
    if (!recorded) return respond((await this.load(userId, attemptId)).items, false);

    const answered = items.map((r) =>
      r.ordinal === item.ordinal ? { ...r, correct: graded.ok, answeredAt: at } : r,
    );
    const steps = correctByStep(answered);
    if (!placementFinished(steps, answered.length)) return respond(answered, false);

    const placed = placeSimple(steps);
    const measured = levelOf(placed);
    const current = await findLearnerLevel(this.db, userId);
    await finishPlacement(this.db, {
      userId,
      attemptId,
      at,
      score: placed.score,
      maxScore: answered.length,
      theta: placed.theta,
      level: levelAfterPlacement(current ?? measured, measured),
    });
    return respond(answered, true);
  }

  private async load(userId: string, attemptId: string) {
    const loaded = await loadPlacementAttempt(this.db, userId, attemptId);
    if (loaded === null) throw new AppError('PLACEMENT_NOT_STARTED');
    return loaded;
  }
}

/**
 * The response, recomputed from the recorded answers. `placeSimple` is deterministic,
 * so a replay after the attempt is scored returns the same result.
 */
function respond(items: readonly PlacementItemRow[], scored: boolean): PlacementAnswerResponse {
  const steps = correctByStep(items);
  const done = scored || placementFinished(steps, items.length);
  const result: PlacementResult | null = done ? placeSimple(steps) : null;
  return parseOwnResponse(PlacementAnswerResponse, { done, result });
}

/** Answers in form order, up to the first unanswered item. */
function correctByStep(items: readonly PlacementItemRow[]): boolean[] {
  const steps: boolean[] = [];
  for (const r of items) {
    if (r.answeredAt === null) break;
    steps.push(r.correct === true);
  }
  return steps;
}

function levelOf(p: PlacementResult): PlacementLevel {
  return { band: p.band, subLevel: p.subLevel, theta: p.theta };
}

/** The learner's copy of an item. The answer key is not included, so it cannot leak. */
function toClientExercise(row: PlacementItemRow): Exercise {
  const payload = row.payload as Record<string, unknown>;
  return {
    ...payload,
    id: row.exerciseId,
    type: row.type,
    ...(row.irtDifficulty !== null ? { irtDifficulty: row.irtDifficulty } : {}),
    ...(row.irtDiscrimination !== null ? { irtDiscrimination: row.irtDiscrimination } : {}),
    ...(row.medianElapsedMs !== null ? { medianElapsedMs: row.medianElapsedMs } : {}),
  } as Exercise;
}
