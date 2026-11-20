import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  QUALITY_MIN_ATTEMPTS,
  QUALITY_MIN_DISCRIMINATION,
  QUALITY_TOO_EASY_ABOVE,
  QUALITY_TOO_HARD_BELOW,
  fetchQuality,
  formatCorrectPercent,
  formatDiscrimination,
  formatMedianSeconds,
  qualityEmptyMessage,
  qualityFilterLabel,
  qualityFlagLabel,
  qualityListQuery,
  qualityRuleLine,
  shortId,
} from '../quality';
import { copy } from '../copy';
import { problemResponse, requestUrl } from './render';

const EXERCISE_ID = '01900000-0000-7000-8000-0000000000c3';
const LESSON_ID = '11111111-1111-7111-8111-111111111111';

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function stubFetch(response: Response): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(() => Promise.resolve(response));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const ROW = {
  exerciseId: EXERCISE_ID,
  lessonId: LESSON_ID,
  type: 'mcq_text' as const,
  attempts: 80,
  correctRate: 0.956,
  medianElapsedMs: 1500,
  irtDiscrimination: 0.3,
  flags: ['too_easy' as const],
};

describe('quality thresholds', () => {
  it('copies CONTENT_QUALITY and builds the rule lines from those numbers', () => {
    expect(QUALITY_MIN_ATTEMPTS).toBe(50);
    expect(QUALITY_TOO_EASY_ABOVE).toBe(0.95);
    expect(QUALITY_TOO_HARD_BELOW).toBe(0.35);
    expect(QUALITY_MIN_DISCRIMINATION).toBe(0.3);
    expect(qualityRuleLine('too_easy')).toBe('Too easy: over 95% right, at least 50 attempts');
    expect(qualityRuleLine('too_hard')).toBe('Too hard: under 35% right, at least 50 attempts');
    expect(qualityRuleLine('non_discriminating')).toBe(
      'Non-discriminating: discrimination under 0.3, at least 50 attempts',
    );
    expect(qualityEmptyMessage()).toBe(
      'Nothing flagged yet — items need at least 50 attempts before they show here.',
    );
  });
});

describe('quality labels', () => {
  it('names each chip and each flag', () => {
    expect(qualityFilterLabel('all')).toBe(copy.qualityAll);
    expect(qualityFlagLabel('too_easy')).toBe(copy.qualityTooEasy);
    expect(qualityFlagLabel('too_hard')).toBe(copy.qualityTooHard);
    expect(qualityFlagLabel('non_discriminating')).toBe(copy.qualityNonDiscriminating);
    expect(qualityFilterLabel('too_hard')).toBe(copy.qualityTooHard);
  });
});

describe('qualityListQuery', () => {
  it('omits flag, limit and an empty cursor for the unfiltered first page', () => {
    expect(qualityListQuery({ flag: 'all' })).toBe('');
    expect(qualityListQuery({ flag: 'all', cursor: '' })).toBe('');
  });

  it('sends one flag and encodes the cursor', () => {
    expect(qualityListQuery({ flag: 'too_easy' })).toBe('flag=too_easy');
    expect(qualityListQuery({ flag: 'too_hard', cursor: 'a b/c' })).toBe(
      'flag=too_hard&cursor=a+b%2Fc',
    );
    expect(qualityListQuery({ flag: 'non_discriminating' })).toBe('flag=non_discriminating');
  });
});

describe('number formatting', () => {
  it('shows a correct rate as a percent to one decimal', () => {
    expect(formatCorrectPercent(0.956)).toBe('95.6');
    expect(formatCorrectPercent(1)).toBe('100.0');
    expect(formatCorrectPercent(0)).toBe('0.0');
    expect(formatCorrectPercent(null)).toBeNull();
  });

  it('shows a median as seconds to one decimal', () => {
    expect(formatMedianSeconds(1500)).toBe('1.5');
    expect(formatMedianSeconds(1000)).toBe('1.0');
    expect(formatMedianSeconds(null)).toBeNull();
  });

  it('shows discrimination to two decimals', () => {
    expect(formatDiscrimination(0.3)).toBe('0.30');
    expect(formatDiscrimination(1.2)).toBe('1.20');
    expect(formatDiscrimination(null)).toBeNull();
  });

  it('keeps the first 8 characters of an id', () => {
    expect(shortId(EXERCISE_ID)).toBe('01900000');
    expect(shortId(EXERCISE_ID)).toHaveLength(8);
  });
});

describe('fetchQuality', () => {
  it('requests the list with the cookie and parses the body', async () => {
    const fetchMock = stubFetch(jsonResponse({ data: [ROW], nextCursor: null }));

    const page = await fetchQuality('flag=too_easy');

    expect(page.data[0]?.exerciseId).toBe(EXERCISE_ID);
    expect(page.nextCursor).toBeNull();
    const [url, init] = fetchMock.mock.calls[0] as [RequestInfo, RequestInit];
    expect(requestUrl(url)).toBe('/v1/admin/quality?flag=too_easy');
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('x-boro-admin')).toBe('1');
  });

  it('omits the question mark when there is no query', async () => {
    const fetchMock = stubFetch(jsonResponse({ data: [], nextCursor: null }));

    const page = await fetchQuality('');

    expect(page.data).toEqual([]);
    expect(requestUrl(fetchMock.mock.calls[0]?.[0] as RequestInfo)).toBe('/v1/admin/quality');
  });

  it('rejects a body that is not the quality list', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(problemResponse(200, 'INTERNAL'))),
    );
    await expect(fetchQuality('flag=too_hard')).rejects.toThrow();
  });
});
