import { LearnerDetail, LearnerSearchQuery, LearnerSearchResponse } from '@boro/schemas';
import { adminFetch } from './api';

/**
 * Learner support data (`20 §5.3` screen 3, `03 AD-4`). Read-only: search, then
 * one learner's summary. Comp, repair, and deletion are later mutations.
 *
 * `normaliseLearnerQuery` is pure. It trims and accepts only what
 * `LearnerSearchQuery` accepts, so the screen can show a field error instead of
 * sending a search the API will reject. A search is audited on the server, and
 * the screen calls `searchLearners` only after this succeeds.
 */

const LEARNERS_PATH = '/v1/admin/learners';
const SEARCH_PATH = `${LEARNERS_PATH}/search`;

/**
 * The last submitted search. It stays in memory: the text can be an email, and
 * a URL is copied into browser history and into access logs. A reload starts
 * empty, which is intended. Sign-out drops it with the rest of the session.
 */
let rememberedQuery: string | null = null;

export function rememberLearnerQuery(q: string): void {
  rememberedQuery = q;
}

export function lastLearnerQuery(): string | null {
  return rememberedQuery;
}

export function forgetLearnerQuery(): void {
  rememberedQuery = null;
}

export type LearnerQueryReason = 'too_short' | 'too_long';

export type LearnerQueryResult =
  | { readonly ok: true; readonly q: string }
  | { readonly ok: false; readonly reason: LearnerQueryReason };

/** React Query key for one submitted search. */
export function learnerSearchKey(q: string): readonly ['admin', 'learners', 'search', string] {
  return ['admin', 'learners', 'search', q];
}

/** React Query key for one learner summary. */
export function learnerDetailKey(id: string): readonly ['admin', 'learners', 'detail', string] {
  return ['admin', 'learners', 'detail', id];
}

export function normaliseLearnerQuery(input: string): LearnerQueryResult {
  const parsed = LearnerSearchQuery.safeParse({ q: input });
  if (parsed.success) return { ok: true, q: parsed.data.q };
  // The schema trims, then applies min and max. A string that still fails at
  // length 2 or more failed the max.
  const tooLong = parsed.error.issues.some((issue) => issue.code === 'too_big');
  return { ok: false, reason: tooLong ? 'too_long' : 'too_short' };
}

/**
 * `POST /v1/admin/learners/search` with `{ q }`. The query is a body, not a
 * query string: `GET /v1/admin/learners?q=` is gone. `q` is the string
 * `normaliseLearnerQuery` accepted.
 */
export function searchLearners(q: string): Promise<LearnerSearchResponse> {
  return adminFetch(SEARCH_PATH, {
    method: 'POST',
    body: JSON.stringify({ q }),
    schema: LearnerSearchResponse,
  });
}

/** `GET /v1/admin/learners/{id}`. */
export function fetchLearner(id: string): Promise<LearnerDetail> {
  return adminFetch(`${LEARNERS_PATH}/${encodeURIComponent(id)}`, { schema: LearnerDetail });
}

/**
 * Local wall time, `YYYY-MM-DD HH:mm:ss`. The payload is UTC; this is only a
 * display for the person reading the record. It is not a day boundary (those
 * use the offset stored on the event — CLAUDE.md §5). A streak's last active
 * day is already a calendar date and is not passed through here.
 */
export function formatLearnerTime(iso: string): string {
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
