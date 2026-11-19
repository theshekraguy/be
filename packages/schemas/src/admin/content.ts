import { z } from 'zod';
import { CursorQuery, IsoDateTime, Uuid, paginated } from '../common/primitives.js';

/**
 * Content status toggles — `20 §5.3` screen 4, `09 §8`, T-074, AQ22. The values are
 * the database's `content_status` enum.
 */
export const AdminContentKind = z.enum(['unit', 'lesson', 'word']);
export type AdminContentKind = z.infer<typeof AdminContentKind>;

export const AdminContentStatus = z.enum(['draft', 'in_review', 'live', 'archived']);
export type AdminContentStatus = z.infer<typeof AdminContentStatus>;

/**
 * `PATCH /v1/admin/content/{kind}/{id}/status`. `from` is the status the editor saw:
 * if someone changed it since, the request is refused (409) rather than overwriting
 * their change.
 */
export const SetContentStatusRequest = z.object({
  from: AdminContentStatus,
  to: AdminContentStatus,
});
export type SetContentStatusRequest = z.infer<typeof SetContentStatusRequest>;

export const SetContentStatusResponse = z.object({
  kind: AdminContentKind,
  id: Uuid,
  status: AdminContentStatus,
  /** AQ24: the `lesson_versions` version a lesson going live was frozen as; else null. */
  publishedVersion: z.number().int().min(1).nullable(),
});
export type SetContentStatusResponse = z.infer<typeof SetContentStatusResponse>;

/**
 * `GET /v1/admin/content` (AQ23): one kind at a time, most recently changed first,
 * so an editor sees what moved. `q` is a case-insensitive PREFIX of the label (a
 * unit's or lesson's slug, a word's lemma).
 */
export const AdminContentListQuery = CursorQuery.extend({
  kind: AdminContentKind,
  status: AdminContentStatus.optional(),
  q: z.string().trim().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type AdminContentListQuery = z.infer<typeof AdminContentListQuery>;

export const AdminContentItem = z.object({
  kind: AdminContentKind,
  id: Uuid,
  label: z.string(),
  status: AdminContentStatus,
  updatedAt: IsoDateTime,
});
export type AdminContentItem = z.infer<typeof AdminContentItem>;

export const AdminContentListResponse = paginated(AdminContentItem);
export type AdminContentListResponse = z.infer<typeof AdminContentListResponse>;
