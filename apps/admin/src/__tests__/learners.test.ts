import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchLearner,
  forgetLearnerQuery,
  formatLearnerTime,
  lastLearnerQuery,
  normaliseLearnerQuery,
  rememberLearnerQuery,
  searchLearners,
} from '../learners';
import { problemResponse, requestUrl } from './render';

const LEARNER_ID = '01900000-0000-7000-8000-0000000000c1';

const HIT = {
  id: LEARNER_ID,
  displayName: 'Rina',
  username: 'rina',
  emailMasked: 'r***@example.com',
  isGuest: false,
  status: 'active',
  createdAt: '2026-01-02T03:04:05.000Z',
  lastActiveAt: '2026-11-19T18:04:05.000Z',
};

const DETAIL = {
  ...HIT,
  email: 'rina@example.com',
  level: { band: 'beginner', subLevel: 4 },
  totals: { xp: 1200, pearls: 40, lessonsCompleted: 18, openMistakes: 6 },
  streak: { current: 5, longest: 11, lastActiveDate: '2026-11-19' },
  forest: { trees: 3, maturedWords: 27 },
};

afterEach(() => {
  forgetLearnerQuery();
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function stubFetch(response: Response): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(() => Promise.resolve(response));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('normaliseLearnerQuery', () => {
  it('trims and accepts a query the contract allows', () => {
    expect(normaliseLearnerQuery('  ab  ')).toEqual({ ok: true, q: 'ab' });
    expect(normaliseLearnerQuery('ab')).toEqual({ ok: true, q: 'ab' });
    expect(normaliseLearnerQuery(`  ${'x'.repeat(254)}  `)).toEqual({
      ok: true,
      q: 'x'.repeat(254),
    });
  });

  it('rejects a query that is shorter than two characters after trimming', () => {
    expect(normaliseLearnerQuery('')).toEqual({ ok: false, reason: 'too_short' });
    expect(normaliseLearnerQuery('   ')).toEqual({ ok: false, reason: 'too_short' });
    expect(normaliseLearnerQuery(' a ')).toEqual({ ok: false, reason: 'too_short' });
  });

  it('rejects a query longer than 254 characters after trimming', () => {
    expect(normaliseLearnerQuery('x'.repeat(255))).toEqual({ ok: false, reason: 'too_long' });
    expect(normaliseLearnerQuery(`  ${'x'.repeat(255)}`)).toEqual({
      ok: false,
      reason: 'too_long',
    });
  });
});

describe('lastLearnerQuery', () => {
  it('remembers a submitted query until it is forgotten', () => {
    expect(lastLearnerQuery()).toBeNull();
    rememberLearnerQuery('rina@example.com');
    expect(lastLearnerQuery()).toBe('rina@example.com');
    forgetLearnerQuery();
    expect(lastLearnerQuery()).toBeNull();
  });
});

describe('formatLearnerTime', () => {
  it('formats the instant in the local zone as YYYY-MM-DD HH:mm:ss', () => {
    const iso = '2026-06-15T18:04:05.000Z';
    const date = new Date(iso);
    const pad = (n: number): string => String(n).padStart(2, '0');
    expect(formatLearnerTime(iso)).toBe(
      `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
    );
    expect(formatLearnerTime(iso)).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });

  it('returns an unparseable value unchanged', () => {
    expect(formatLearnerTime('not-a-time')).toBe('not-a-time');
  });
});

describe('searchLearners', () => {
  it('requests the search with the cookie and parses the hits', async () => {
    const fetchMock = stubFetch(jsonResponse({ data: [HIT] }));

    const page = await searchLearners('a@example.com');

    expect(page.data[0]?.displayName).toBe('Rina');
    const [url, init] = fetchMock.mock.calls[0] as [RequestInfo, RequestInit];
    expect(requestUrl(url)).toBe('/v1/admin/learners/search');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ q: 'a@example.com' }));
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('x-boro-admin')).toBe('1');
    expect(new Headers(init.headers).get('content-type')).toBe('application/json');
  });

  it('rejects a body that is not the search response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(problemResponse(200, 'INTERNAL'))),
    );
    await expect(searchLearners('rina')).rejects.toThrow();
  });
});

describe('fetchLearner', () => {
  it('requests one learner and parses the summary', async () => {
    const fetchMock = stubFetch(jsonResponse(DETAIL));

    const learner = await fetchLearner(LEARNER_ID);

    expect(learner.email).toBe('rina@example.com');
    expect(learner.totals.xp).toBe(1200);
    const [url, init] = fetchMock.mock.calls[0] as [RequestInfo, RequestInit];
    expect(requestUrl(url)).toBe(`/v1/admin/learners/${LEARNER_ID}`);
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('x-boro-admin')).toBe('1');
  });

  it('rejects a body that is not the summary', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonResponse({ id: LEARNER_ID }))),
    );
    await expect(fetchLearner(LEARNER_ID)).rejects.toThrow();
  });
});
