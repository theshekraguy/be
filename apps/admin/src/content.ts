import {
  AdminContentListResponse,
  SetContentStatusResponse,
  type AdminContentKind,
  type AdminContentStatus,
  type SetContentStatusRequest,
} from '@boro/schemas';
import { AdminApiError, adminFetch } from './api';
import { copy } from './copy';

/**
 * Content status screen (`20 §5.3` screen 4, AQ22, AQ23).
 *
 * The move table mirrors the keys of `CONTENT_TRANSITIONS` in
 * `packages/learning-engine/src/content/workflow.ts`. This app does not import
 * the engine (CLAUDE.md §3.1). Which role may make a move stays on the server:
 * the row shows every move that exists, and a 403 is the refusal.
 */

const CONTENT_PATH = '/v1/admin/content';

/**
 * `q` max length on `AdminContentListQuery`. The field stops here so a search
 * is never a value the contract rejects.
 */
export const CONTENT_SEARCH_MAX = 64;

export const CONTENT_KINDS = [
  'unit',
  'lesson',
  'word',
] as const satisfies readonly AdminContentKind[];

/** `all` omits the status param. The rest are the `content_status` codes. */
export const CONTENT_STATUS_FILTERS = ['all', 'draft', 'in_review', 'live', 'archived'] as const;
export type ContentStatusFilter = (typeof CONTENT_STATUS_FILTERS)[number];

export interface ContentMove {
  readonly from: AdminContentStatus;
  readonly to: AdminContentStatus;
  readonly label: string;
}

/**
 * Button order within a status follows the brief: for `in_review`, approve
 * before the return to draft. The set of keys is `CONTENT_TRANSITIONS`.
 */
const CONTENT_MOVES: readonly ContentMove[] = [
  { from: 'draft', to: 'in_review', label: copy.contentSendToReview },
  { from: 'in_review', to: 'live', label: copy.contentApprove },
  { from: 'in_review', to: 'draft', label: copy.contentBackToDraft },
  { from: 'live', to: 'archived', label: copy.contentArchive },
  { from: 'archived', to: 'draft', label: copy.contentBackToDraft },
];

export interface ContentListParams {
  readonly kind: AdminContentKind;
  readonly status: ContentStatusFilter;
  readonly q: string;
  readonly cursor?: string;
}

/** React Query key for one filter set. The cursor is a page param, not part of the key. */
export function contentListKey(query: string): readonly ['admin', 'content', string] {
  return ['admin', 'content', query];
}

export function isContentStatusFilter(value: string): value is ContentStatusFilter {
  return CONTENT_STATUS_FILTERS.some((filter) => filter === value);
}

/** The moves that exist from `status`, in the order the row shows them. */
export function movesForStatus(status: AdminContentStatus): readonly ContentMove[] {
  return CONTENT_MOVES.filter((move) => move.from === status);
}

/**
 * The only confirm on the screen. Approving is what makes an item visible to
 * learners (I6). Every other move is sent as soon as its button is pressed.
 */
export function contentMoveNeedsConfirm(from: AdminContentStatus, to: AdminContentStatus): boolean {
  return from === 'in_review' && to === 'live';
}

/**
 * Query string for `GET /v1/admin/content`, without the leading `?`.
 * `kind` is always present. `all` omits `status`. A blank `q` is omitted, and
 * what remains is trimmed — the server matches a prefix, so the client must
 * not add a wildcard. An empty cursor is the first page.
 */
export function contentListQuery(params: ContentListParams): string {
  const search = new URLSearchParams();
  search.set('kind', params.kind);
  if (params.status !== 'all') search.set('status', params.status);
  const q = params.q.trim();
  if (q.length > 0) search.set('q', q);
  if (params.cursor !== undefined && params.cursor.length > 0) search.set('cursor', params.cursor);
  return search.toString();
}

/** `GET /v1/admin/content`. `query` is the string `contentListQuery` returns. */
export function fetchContentList(query: string): Promise<AdminContentListResponse> {
  const path = query.length === 0 ? CONTENT_PATH : `${CONTENT_PATH}?${query}`;
  return adminFetch(path, { schema: AdminContentListResponse });
}

/** `PATCH /v1/admin/content/{kind}/{id}/status`. `from` is the status on screen. */
export function patchContentStatus(
  kind: AdminContentKind,
  id: string,
  body: SetContentStatusRequest,
): Promise<SetContentStatusResponse> {
  return adminFetch(`${CONTENT_PATH}/${kind}/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify(body),
    schema: SetContentStatusResponse,
  });
}

/**
 * The row's new status after a successful move. Other rows, the label and the
 * updated time stay as they were: the PATCH response is `{ kind, id, status }`
 * and has no new time (AQ22). The list is not reordered.
 */
export function applyContentStatus(
  pages: readonly AdminContentListResponse[],
  id: string,
  status: AdminContentStatus,
): AdminContentListResponse[] {
  return pages.map((page) => ({
    ...page,
    data: page.data.map((row) => (row.id === id ? { ...row, status } : row)),
  }));
}

/**
 * Copy for a failed move, on that row. 403 is the role refusal. 409 is the
 * stale `from`. 422, 404 and anything else use the screen's generic error.
 */
export function contentMoveMessage(err: unknown): string {
  if (err instanceof AdminApiError && err.status === 403) return copy.contentForbidden;
  if (err instanceof AdminApiError && err.status === 409) return copy.contentConflict;
  return copy.unexpected;
}

/**
 * Local wall time, `YYYY-MM-DD HH:mm:ss`. The payload is UTC; this is only a
 * display for the person at the screen. It is not a day boundary (those use
 * the offset stored on the event — CLAUDE.md §5).
 */
export function formatContentUpdated(iso: string): string {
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
