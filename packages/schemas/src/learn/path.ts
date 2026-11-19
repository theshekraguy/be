import { z } from 'zod';
import { LocalisedText, Uuid } from '../common/primitives.js';

/**
 * `GET /v1/learn/path` — the unit map (`03 PA-1`, T-033; `05 §16` AQ15). Units and
 * their lessons in teaching order, each lesson with its node state (engine
 * `pathStatuses`, P60). Titles are content from `translations`; null when a unit or
 * lesson has none yet, and the client shows its own "Unit N" copy.
 */
export const PathNodeStatus = z.enum(['complete', 'current', 'locked']);
export type PathNodeStatus = z.infer<typeof PathNodeStatus>;

export const PathLesson = z.object({
  id: Uuid,
  ordinal: z.number().int(),
  kind: z.string().min(1),
  estimatedMinutes: z.number().int().positive(),
  status: PathNodeStatus,
  timesCompleted: z.number().int().min(0),
  title: LocalisedText.nullable(),
});
export type PathLesson = z.infer<typeof PathLesson>;

export const PathUnit = z.object({
  id: Uuid,
  ordinal: z.number().int(),
  cefr: z.string().min(1),
  icon: z.string().nullable(),
  /** A `packages/tokens` colour token name, never a hex value. */
  colorToken: z.string().nullable(),
  title: LocalisedText.nullable(),
  lessons: z.array(PathLesson),
});
export type PathUnit = z.infer<typeof PathUnit>;

export const PathResponse = z.object({
  units: z.array(PathUnit),
  /** The `current` lesson, or null when every live lesson is complete. */
  currentLessonId: Uuid.nullable(),
});
export type PathResponse = z.infer<typeof PathResponse>;
