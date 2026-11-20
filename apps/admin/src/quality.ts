import { ContentQualityListResponse, type ContentQualityFlag } from '@boro/schemas';
import { adminFetch } from './api';
import {
  copy,
  qualityEmptyCopy,
  qualityNonDiscriminatingRule,
  qualityTooEasyRule,
  qualityTooHardRule,
} from './copy';

/**
 * Content quality screen (`20 §5.3` screen 2, `09 §5.2`).
 *
 * The four thresholds are `CONTENT_QUALITY` in
 * `packages/learning-engine/src/constants.ts`: `minAttempts`, `tooEasyAbove`,
 * `tooHardBelow`, `minDiscrimination`. This app does not import the engine
 * (CLAUDE.md §3.1), so the numbers are copied here and the rule lines are
 * built from them.
 */
export const QUALITY_MIN_ATTEMPTS = 50;
export const QUALITY_TOO_EASY_ABOVE = 0.95;
export const QUALITY_TOO_HARD_BELOW = 0.35;
export const QUALITY_MIN_DISCRIMINATION = 0.3;

/** A correct rate is a ratio. The column and the rule lines show a percent. */
const PERCENT_SCALE = 100;

/** The brief: correct rate to one decimal, median time to one, discrimination to two. */
const CORRECT_DECIMALS = 1;
const MEDIAN_DECIMALS = 1;
const DISCRIMINATION_DECIMALS = 2;

/** `medianElapsedMs` is milliseconds. The column shows seconds. */
const MS_PER_SECOND = 1000;

/** The brief: the id column shows the first 8 characters. The title keeps the rest. */
const SHORT_ID_LENGTH = 8;

const QUALITY_PATH = '/v1/admin/quality';

/**
 * Chip order after All, which is also the order of the rule lines. The set is
 * `ContentQualityFlag`.
 */
export const QUALITY_FLAGS = [
  'too_easy',
  'too_hard',
  'non_discriminating',
] as const satisfies readonly ContentQualityFlag[];

export const QUALITY_FILTERS = ['all', ...QUALITY_FLAGS] as const;
export type QualityFlagFilter = (typeof QUALITY_FILTERS)[number];

const FLAG_LABELS = {
  too_easy: copy.qualityTooEasy,
  too_hard: copy.qualityTooHard,
  non_discriminating: copy.qualityNonDiscriminating,
} as const satisfies Record<ContentQualityFlag, string>;

const RULE_LINES = {
  too_easy: qualityTooEasyRule(
    Math.round(QUALITY_TOO_EASY_ABOVE * PERCENT_SCALE),
    QUALITY_MIN_ATTEMPTS,
  ),
  too_hard: qualityTooHardRule(
    Math.round(QUALITY_TOO_HARD_BELOW * PERCENT_SCALE),
    QUALITY_MIN_ATTEMPTS,
  ),
  non_discriminating: qualityNonDiscriminatingRule(
    String(QUALITY_MIN_DISCRIMINATION),
    QUALITY_MIN_ATTEMPTS,
  ),
} as const satisfies Record<ContentQualityFlag, string>;

export interface QualityListParams {
  readonly flag: QualityFlagFilter;
  readonly cursor?: string;
}

/** React Query key for one filter. The cursor is a page param, not part of the key. */
export function qualityListKey(query: string): readonly ['admin', 'quality', string] {
  return ['admin', 'quality', query];
}

/**
 * Query string for `GET /v1/admin/quality`, without the leading `?`.
 * `all` omits `flag`. An empty cursor is the first page. `limit` stays off
 * the query so the server default applies.
 */
export function qualityListQuery(params: QualityListParams): string {
  const search = new URLSearchParams();
  if (params.flag !== 'all') search.set('flag', params.flag);
  if (params.cursor !== undefined && params.cursor.length > 0) search.set('cursor', params.cursor);
  return search.toString();
}

/** `GET /v1/admin/quality`. `query` is the string `qualityListQuery` returns. */
export function fetchQuality(query: string): Promise<ContentQualityListResponse> {
  const path = query.length === 0 ? QUALITY_PATH : `${QUALITY_PATH}?${query}`;
  return adminFetch(path, { schema: ContentQualityListResponse });
}

export function qualityFlagLabel(flag: ContentQualityFlag): string {
  return FLAG_LABELS[flag];
}

export function qualityFilterLabel(filter: QualityFlagFilter): string {
  if (filter === 'all') return copy.qualityAll;
  return qualityFlagLabel(filter);
}

export function qualityRuleLine(flag: ContentQualityFlag): string {
  return RULE_LINES[flag];
}

export function qualityEmptyMessage(): string {
  return qualityEmptyCopy(QUALITY_MIN_ATTEMPTS);
}

/** `null` when the rate was not recorded. Otherwise a percent to one decimal, e.g. `95.6`. */
export function formatCorrectPercent(rate: number | null): string | null {
  if (rate === null) return null;
  return (rate * PERCENT_SCALE).toFixed(CORRECT_DECIMALS);
}

/** `null` when no median was recorded. Otherwise seconds to one decimal. */
export function formatMedianSeconds(ms: number | null): string | null {
  if (ms === null) return null;
  return (ms / MS_PER_SECOND).toFixed(MEDIAN_DECIMALS);
}

/** `null` when discrimination was not recorded. Otherwise two decimals. */
export function formatDiscrimination(value: number | null): string | null {
  if (value === null) return null;
  return value.toFixed(DISCRIMINATION_DECIMALS);
}

/** The first characters of an id. The caller puts the full id on `title`. */
export function shortId(id: string): string {
  return id.slice(0, SHORT_ID_LENGTH);
}
