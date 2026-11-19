import { z } from 'zod';
import { IsoDateTime, Uuid } from '../common/primitives.js';
import { Exercise } from '../content/exercise.js';
import { PlacementResult } from '../gamify/progress.js';
import { SubmittedAnswer } from '../learn/session.js';

/**
 * Placement, v0.1 — `20 §6.2`, `03 ON-4`, AQ19. A fixed form, easy → hard, answered one
 * item at a time so the server can stop early after three wrong in a row. The learner
 * never sees whether an item was right: placement is a measurement, not a lesson.
 */

export const PlacementItem = z.object({
  /** 1-based position in this attempt's form. */
  ordinal: z.number().int().min(1),
  itemId: Uuid,
  /** The learner's copy — the answer key never leaves the server. */
  exercise: Exercise,
});
export type PlacementItem = z.infer<typeof PlacementItem>;

/** `POST /v1/assess/placement`: starts a placement, or resumes the unfinished one. */
export const PlacementStartResponse = z.object({
  attemptId: Uuid,
  items: z.array(PlacementItem).min(1).max(25),
  /** Ordinals already answered, so a resumed test continues where it stopped. */
  answeredOrdinals: z.array(z.number().int().min(1)),
  expiresAt: IsoDateTime,
});
export type PlacementStartResponse = z.infer<typeof PlacementStartResponse>;

/** `POST /v1/assess/placement/{attemptId}/answers`. */
export const PlacementAnswerRequest = z.object({
  itemId: Uuid,
  answer: SubmittedAnswer,
  /** Monotonic time on item (`07 §12.6`); stored for calibration, never trusted for scoring. */
  elapsedMs: z.number().int().min(0).max(600_000),
});
export type PlacementAnswerRequest = z.infer<typeof PlacementAnswerRequest>;

export const PlacementAnswerResponse = z.object({
  /** True once every item is answered or the early stop fired. */
  done: z.boolean(),
  /** Present exactly when `done`. */
  result: PlacementResult.nullable(),
});
export type PlacementAnswerResponse = z.infer<typeof PlacementAnswerResponse>;
