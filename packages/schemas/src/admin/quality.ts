import { z } from 'zod';
import { CursorQuery, Uuid, paginated } from '../common/primitives.js';
import { ExerciseType } from '../content/exerciseTypes.js';

/**
 * The content-quality dashboard — `20 §5.3` screen 2, `09 §5.2`, T-072a. Read-only:
 * the nightly job writes the columns; this only lists what is already flagged.
 */
export const ContentQualityFlag = z.enum(['too_easy', 'too_hard', 'non_discriminating']);
export type ContentQualityFlag = z.infer<typeof ContentQualityFlag>;

/**
 * `GET /v1/admin/quality`. `flag` narrows to one problem; omitted, the list is every
 * live exercise that has at least one. Most attempts first, keyset on `(attempts, id)`.
 */
export const ContentQualityQuery = CursorQuery.extend({
  flag: ContentQualityFlag.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type ContentQualityQuery = z.infer<typeof ContentQualityQuery>;

export const ContentQualityItem = z.object({
  exerciseId: Uuid,
  lessonId: Uuid.nullable(),
  type: ExerciseType,
  attempts: z.number().int().nonnegative(),
  correctRate: z.number().nullable(),
  medianElapsedMs: z.number().int().nullable(),
  irtDiscrimination: z.number().nullable(),
  flags: z.array(ContentQualityFlag),
});
export type ContentQualityItem = z.infer<typeof ContentQualityItem>;

export const ContentQualityListResponse = paginated(ContentQualityItem);
export type ContentQualityListResponse = z.infer<typeof ContentQualityListResponse>;
