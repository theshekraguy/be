import { z } from 'zod';
import { Uuid } from '../common/primitives.js';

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
});
export type SetContentStatusResponse = z.infer<typeof SetContentStatusResponse>;
