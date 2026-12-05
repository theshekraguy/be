import { AuditListResponse, Uuid } from '@boro/schemas';
import { adminFetch } from './api';

/**
 * Audit log viewer data (`20 §5.3` screen 5, AQ21).
 *
 * `auditSearch` is pure: it turns the filter form into a query string and refuses
 * a non-UUID actor or entity id, so the screen can show a field error instead of
 * sending a request the API will reject.
 */

const AUDIT_PATH = '/v1/admin/audit';

/** Pretty-print width for `JSON.stringify`. Not a layout length. */
const JSON_INDENT = 2;

export type AuditIdField = 'actorId' | 'entityId';

export interface AuditSearchInput {
  readonly actorId: string;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string;
}

export type AuditSearchResult =
  | { readonly ok: true; readonly query: string }
  | { readonly ok: false; readonly fields: readonly AuditIdField[] };

/** React Query key for one filter set. The cursor is a page param, not part of the key. */
export function auditListKey(query: string): readonly ['admin', 'audit', string] {
  return ['admin', 'audit', query];
}

export function auditSearch(params: AuditSearchInput): AuditSearchResult {
  const actorId = params.actorId.trim();
  const action = params.action.trim();
  const entityType = params.entityType.trim();
  const entityId = params.entityId.trim();

  const fields: AuditIdField[] = [];
  if (actorId.length > 0 && !Uuid.safeParse(actorId).success) fields.push('actorId');
  if (entityId.length > 0 && !Uuid.safeParse(entityId).success) fields.push('entityId');
  if (fields.length > 0) return { ok: false, fields };

  const search = new URLSearchParams();
  if (actorId.length > 0) search.set('actorId', actorId);
  if (action.length > 0) search.set('action', action);
  if (entityType.length > 0) search.set('entityType', entityType);
  if (entityId.length > 0) search.set('entityId', entityId);
  return { ok: true, query: search.toString() };
}

/**
 * Adds the keyset cursor to a filter query from `auditSearch`. An empty cursor
 * is the first page, so the filter string is returned unchanged.
 */
export function auditPageQuery(filters: string, cursor: string | undefined): string {
  if (cursor === undefined || cursor.length === 0) return filters;
  const params = new URLSearchParams(filters);
  params.set('cursor', cursor);
  return params.toString();
}

/** `GET /v1/admin/audit`. `query` is the string `auditPageQuery` returns, without `?`. */
export function fetchAudit(query: string): Promise<AuditListResponse> {
  const path = query.length === 0 ? AUDIT_PATH : `${AUDIT_PATH}?${query}`;
  return adminFetch(path, { schema: AuditListResponse });
}

/**
 * Local wall time, `YYYY-MM-DD HH:mm:ss`. The payload is UTC; this is only a
 * display for the person reading the log. It is not a day boundary (those use
 * the offset stored on the event — CLAUDE.md §5).
 */
export function formatAuditTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number): string => String(n).padStart(2, '0');
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());
  return `${date.getFullYear()}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

/** `null` when the row names no entity. Otherwise the type, the id, or both. */
export function formatAuditEntity(
  entityType: string | null,
  entityId: string | null,
): string | null {
  if (entityType === null && entityId === null) return null;
  if (entityType === null) return entityId;
  if (entityId === null) return entityType;
  return `${entityType} ${entityId}`;
}

/**
 * `null` when that side was not recorded, so the screen can show the empty mark
 * instead of the word "null".
 */
export function formatAuditJson(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return JSON.stringify(value, null, JSON_INDENT);
}

/**
 * An id as the audit table shows it: its last characters. Our ids are UUIDv7, whose
 * first eight characters are a timestamp that rows written within a minute share,
 * so the head would print the same text for every actor and entity. The tail is
 * random. The full id is the cell's title and is shown whole on the expanded row.
 */
const AUDIT_ID_TAIL = 8;

export function auditShortId(id: string): string {
  return `…${id.slice(-AUDIT_ID_TAIL)}`;
}
