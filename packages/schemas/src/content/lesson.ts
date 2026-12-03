import { z } from 'zod';
import { Band, Cefr, IsoDateTime, LocalisedText, SkillKey, Uuid } from '../common/primitives.js';
import { Exercise, ExerciseAnswerKey } from './exercise.js';

/** The lesson payload — `02 §5.1`, the canonical structure. Do not vary it. */

export const ContentStatus = z.enum(['draft', 'in_review', 'live', 'retired']);

export const LessonObjective = LocalisedText;

export const Lesson = z.object({
  id: Uuid,
  /** Authoring slug, e.g. `lsn_bgn_u04_l02`. */
  slug: z.string().min(1),
  unitId: Uuid,
  ordinal: z.number().int().min(1),
  title: LocalisedText,
  band: Band,
  cefr: Cefr,
  estimatedMinutes: z.number().int().min(1).max(60),
  objectives: z.array(LessonObjective).min(1).max(5),
  teachesSkills: z.array(Uuid),
  teachesWords: z.array(Uuid),
  /** `02 §5.1`: 0.7 means 70% new material, 30% pulled from the learner's due cards. */
  newItemRatio: z.number().min(0).max(1),
  /**
   * `02 §5.1`: 12–18 items. Below 12 the session feels trivial; above 18 completion
   * rate drops. `07 §14` selection.minItems/maxItems hold the same bounds.
   */
  exercises: z.array(Exercise).min(12).max(18),
  stageGates: z.object({
    heartsEnabled: z.boolean(),
    /** Lessons never "fail" — they end when the item queue empties (`02 §5.1`). */
    passThreshold: z.literal(0),
  }),
  version: z.number().int().min(1),
  status: ContentStatus,
});
export type Lesson = z.infer<typeof Lesson>;

export const Unit = z.object({
  id: Uuid,
  slug: z.string().min(1),
  courseId: Uuid,
  ordinal: z.number().int().min(1),
  title: LocalisedText,
  theme: LocalisedText,
  band: Band,
  cefr: Cefr,
  lessonCount: z.number().int().min(1),
  /** One checkpoint quiz per unit, 70% to pass, repair set on fail (`20 §3.2`). */
  checkpointId: Uuid.nullable(),
  status: ContentStatus,
});
export type Unit = z.infer<typeof Unit>;

export const Course = z.object({
  id: Uuid,
  slug: z.string().min(1),
  title: LocalisedText,
  band: Band,
  /** The learner's L1. `05 §6`: multi-L1 is a hook, not a v0.1 feature. */
  l1Locale: z.literal('bn'),
  targetLocale: z.literal('en'),
  unitCount: z.number().int().min(1),
  status: ContentStatus,
});
export type Course = z.infer<typeof Course>;

/** A grammar topic. The explanation is authored, never LLM-generated (`02 §5.3`). */
export const Skill = z.object({
  id: Uuid,
  slug: z.string().min(1),
  key: SkillKey,
  title: LocalisedText,
  /** Tier 1: one rule line, two examples, one BD-error warning. */
  explanation: LocalisedText,
  /** Tier 2: a simpler restatement, shown after a second error (`02 §5.3`). */
  explanationSimple: LocalisedText.nullable(),
  examples: z.array(LocalisedText).max(4),
  commonBdError: LocalisedText.nullable(),
  status: ContentStatus,
});
export type Skill = z.infer<typeof Skill>;

/**
 * A downloadable lesson pack — `05 §8.4`. The checksum is verified before unpacking;
 * a mismatch is `CONTENT_PACK_CHECKSUM_MISMATCH`, never a silent half-install.
 */
export const LessonPackManifest = z.object({
  packId: Uuid,
  unitId: Uuid,
  version: z.number().int().min(1),
  lessonIds: z.array(Uuid).min(1),
  sizeBytes: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  audioAssetCount: z.number().int().min(0),
  url: z.url(),
  expiresAt: IsoDateTime,
});
export type LessonPackManifest = z.infer<typeof LessonPackManifest>;

/**
 * One item of a downloaded pack: what the lesson screen needs to DRAW and GRADE the
 * exercise with the radio off (I2, `05 §8.4`).
 *
 * Unlike a session's queue item, this carries the answer key. That is the trade-off
 * offline play asks for, and it is safe because the device's grade is only ever
 * provisional: every answer is re-graded by the server on sync (I8, `05 §16` AQ13).
 * A learner who reads the key gains nothing they could not get by answering.
 */
export const LessonPackItem = z.object({
  itemId: Uuid,
  /** Authoring order inside the lesson. */
  ordinal: z.number().int(),
  exercise: Exercise,
  answerKey: ExerciseAnswerKey,
  wordId: Uuid.nullable(),
  senseId: Uuid.nullable(),
  skillId: Uuid.nullable(),
});
export type LessonPackItem = z.infer<typeof LessonPackItem>;

export const LessonPackLesson = z.object({
  lessonId: Uuid,
  /** The `lesson_versions` row this lesson was frozen from (AQ24). */
  lessonVersionId: Uuid,
  version: z.number().int().min(1),
  ordinal: z.number().int().min(1),
  kind: z.string().min(1),
  /** Null unless both languages exist (I1: never one language alone). */
  title: LocalisedText.nullable(),
  items: z.array(LessonPackItem),
});
export type LessonPackLesson = z.infer<typeof LessonPackLesson>;

/**
 * The body of a lesson pack — `GET /v1/learn/units/{unitId}/packs/{packId}` (`24 §5`
 * P96). Served as canonical JSON (keys sorted, no whitespace), so its SHA-256 is the
 * manifest's `sha256` byte for byte. `sha256` is the pack's real identity; `version` is
 * for humans and logs.
 */
export const LessonPackContent = z.object({
  packId: Uuid,
  unitId: Uuid,
  version: z.number().int().min(1),
  lessons: z.array(LessonPackLesson).min(1),
});
export type LessonPackContent = z.infer<typeof LessonPackContent>;
