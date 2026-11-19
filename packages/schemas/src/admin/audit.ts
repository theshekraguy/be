import { z } from 'zod';
import { CursorQuery, IsoDateTime, Uuid, paginated } from '../common/primitives.js';

/**
 * The audit log viewer — `20 §5.3` screen 5, T-074, AQ21. Read-only: `audit_log` is
 * append-only and nothing here can change it.
 */
export const AuditQuery = CursorQuery.extend({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  actorId: Uuid.optional(),
  /** `domain.verb`, e.g. `admin.login`; exact match. */
  action: z.string().min(1).max(64).optional(),
  entityType: z.string().min(1).max(64).optional(),
  entityId: Uuid.optional(),
});
export type AuditQuery = z.infer<typeof AuditQuery>;

export const AuditEntry = z.object({
  id: Uuid,
  at: IsoDateTime,
  /** Null for a system action or a failed sign-in (no account is named). */
  actorId: Uuid.nullable(),
  action: z.string(),
  entityType: z.string().nullable(),
  entityId: Uuid.nullable(),
  /** The row before and after the change, as the mutation recorded it. */
  before: z.unknown(),
  after: z.unknown(),
  ip: z.string().nullable(),
});
export type AuditEntry = z.infer<typeof AuditEntry>;

/** Newest first, keyset-paginated (`05 §4.3`). */
export const AuditListResponse = paginated(AuditEntry);
export type AuditListResponse = z.infer<typeof AuditListResponse>;
