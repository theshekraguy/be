import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copy } from '../copy';
import {
  formatCorrectPercent,
  formatDiscrimination,
  formatMedianSeconds,
  qualityEmptyMessage,
  qualityRuleLine,
  shortId,
} from '../quality';
import { meResponse, problemResponse, renderAdmin, requestUrl } from './render';

const EX_A = '01900000-0000-7000-8000-0000000000c3';
const EX_B = '01900000-0000-7000-8000-0000000000d4';
const LESSON_A = '11111111-1111-7111-8111-111111111111';

afterEach(() => {
  vi.unstubAllGlobals();
});

function item(
  overrides: Partial<{
    exerciseId: string;
    lessonId: string | null;
    type: string;
    attempts: number;
    correctRate: number | null;
    medianElapsedMs: number | null;
    irtDiscrimination: number | null;
    flags: readonly string[];
  }> = {},
): Record<string, unknown> {
  return {
    exerciseId: EX_A,
    lessonId: LESSON_A,
    type: 'mcq_text',
    attempts: 80,
    correctRate: 0.956,
    medianElapsedMs: 1500,
    irtDiscrimination: 0.3,
    flags: ['too_easy', 'non_discriminating'],
    ...overrides,
  };
}

function listJson(data: readonly Record<string, unknown>[], nextCursor: string | null): Response {
  return new Response(JSON.stringify({ data, nextCursor }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function stubQuality(onQuality: (url: string) => Response): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = requestUrl(input);
    if (url === '/v1/admin/auth/me') return Promise.resolve(meResponse(['owner']));
    if (url.startsWith('/v1/admin/quality')) return Promise.resolve(onQuality(url));
    return Promise.resolve(problemResponse(500, 'INTERNAL'));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function qualityUrls(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls
    .map((call) => requestUrl(call[0] as RequestInfo | URL))
    .filter((url) => url.startsWith('/v1/admin/quality'));
}

describe('content quality screen', () => {
  it('renders a page in the order the API returned it', async () => {
    const easy = item({ exerciseId: EX_A, type: 'mcq_text', attempts: 80 });
    const hard = item({
      exerciseId: EX_B,
      lessonId: null,
      type: 'dictation',
      attempts: 50,
      correctRate: null,
      medianElapsedMs: null,
      irtDiscrimination: null,
      flags: [],
    });
    const fetchMock = stubQuality(() => listJson([easy, hard], null));

    renderAdmin('/quality');

    const first = await screen.findByText('mcq_text');
    const second = screen.getByText('dictation');
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);

    expect(screen.getByRole('heading', { name: copy.qualityTitle })).toBeTruthy();
    expect(screen.getByRole('table', { name: copy.qualityTitle })).toBeTruthy();
    for (const header of [
      copy.qualityExercise,
      copy.qualityType,
      copy.qualityLesson,
      copy.qualityAttempts,
      copy.qualityCorrect,
      copy.qualityMedian,
      copy.qualityDiscrimination,
      copy.qualityFlags,
    ]) {
      expect(screen.getByRole('columnheader', { name: header })).toBeTruthy();
    }
    for (const filter of [
      copy.qualityAll,
      copy.qualityTooEasy,
      copy.qualityTooHard,
      copy.qualityNonDiscriminating,
    ]) {
      expect(screen.getByRole('button', { name: filter })).toBeTruthy();
    }
    for (const flag of ['too_easy', 'too_hard', 'non_discriminating'] as const) {
      expect(screen.getByText(qualityRuleLine(flag))).toBeTruthy();
    }

    expect(screen.getByTitle(EX_A).textContent).toBe(shortId(EX_A));
    expect(screen.getByTitle(LESSON_A).textContent).toBe(shortId(LESSON_A));
    expect(screen.getByText('80')).toBeTruthy();
    expect(screen.getByText(formatCorrectPercent(0.956) ?? '')).toBeTruthy();
    expect(screen.getByText(formatMedianSeconds(1500) ?? '')).toBeTruthy();
    expect(screen.getByText(formatDiscrimination(0.3) ?? '')).toBeTruthy();
    expect(screen.getAllByText(copy.qualityTooEasy).length).toBeGreaterThan(1);
    expect(screen.getAllByText(copy.qualityNonDiscriminating).length).toBeGreaterThan(1);

    const dashes = screen.getAllByText(copy.qualityNone);
    expect(dashes.length).toBeGreaterThanOrEqual(4);
    expect(screen.queryByRole('button', { name: copy.qualityLoadMore })).toBeNull();

    const [url, init] = fetchMock.mock.calls.find(
      (call) => requestUrl(call[0] as RequestInfo | URL) === '/v1/admin/quality',
    ) as [RequestInfo, RequestInit];
    expect(requestUrl(url)).toBe('/v1/admin/quality');
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('x-boro-admin')).toBe('1');
  });

  it('appends the next page and hides Load more when the cursor runs out', async () => {
    const cursor = 'eyJwYWdlIjoyfQ';
    const fetchMock = stubQuality((url) => {
      const page = new URL(url, 'http://admin.test').searchParams.get('cursor');
      if (page === null) return listJson([item({ exerciseId: EX_A, type: 'mcq_text' })], cursor);
      return listJson([item({ exerciseId: EX_B, type: 'dictation', lessonId: null })], null);
    });

    renderAdmin('/quality');

    expect(await screen.findByText('mcq_text')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: copy.qualityLoadMore }));

    const second = await screen.findByText('dictation');
    const first = screen.getByText('mcq_text');
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(screen.queryByRole('button', { name: copy.qualityLoadMore })).toBeNull();

    const urls = qualityUrls(fetchMock).map((url) => new URL(url, 'http://admin.test'));
    expect(urls[0]?.searchParams.get('cursor')).toBeNull();
    expect(urls[0]?.searchParams.get('flag')).toBeNull();
    expect(urls.some((url) => url.searchParams.get('cursor') === cursor)).toBe(true);
  });

  it('sends the flag the chip names and drops it for All', async () => {
    const fetchMock = stubQuality((url) => {
      const flag = new URL(url, 'http://admin.test').searchParams.get('flag');
      if (flag === 'too_hard') {
        return listJson([item({ exerciseId: EX_B, type: 'dictation', flags: ['too_hard'] })], null);
      }
      return listJson([item({ type: 'mcq_text' })], null);
    });
    renderAdmin('/quality');
    expect(await screen.findByText('mcq_text')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: copy.qualityTooHard }));
    expect(await screen.findByText('dictation')).toBeTruthy();
    expect(screen.queryByText('mcq_text')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: copy.qualityAll }));
    expect(await screen.findByText('mcq_text')).toBeTruthy();
    expect(screen.queryByText('dictation')).toBeNull();

    const urls = qualityUrls(fetchMock).map((url) => new URL(url, 'http://admin.test'));
    expect(urls.some((url) => url.searchParams.get('flag') === 'too_hard')).toBe(true);
    expect(urls.some((url) => url.searchParams.get('flag') === null)).toBe(true);
    expect(urls.some((url) => url.searchParams.has('limit'))).toBe(false);
  });

  it('shows the role message on 403', async () => {
    stubQuality(() => problemResponse(403, 'FORBIDDEN'));
    renderAdmin('/quality');

    expect(await screen.findByText(copy.qualityForbidden)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: copy.retry })).toBeNull();
    expect(screen.queryByRole('button', { name: copy.qualityLoadMore })).toBeNull();
  });

  it('shows the empty line when nothing is flagged', async () => {
    stubQuality(() => listJson([], null));
    renderAdmin('/quality');

    expect(await screen.findByText(qualityEmptyMessage())).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: copy.qualityLoadMore })).toBeNull();
  });

  it('shows the generic error and retries', async () => {
    let attempts = 0;
    stubQuality(() => {
      attempts += 1;
      if (attempts === 1) return problemResponse(500, 'INTERNAL');
      return listJson([item({ type: 'mcq_text' })], null);
    });
    renderAdmin('/quality');

    expect(await screen.findByText(copy.unexpected)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: copy.retry }));
    expect(await screen.findByText('mcq_text')).toBeTruthy();
    expect(attempts).toBe(2);
  });

  it('sends a 401 from the quality list to the login page', async () => {
    stubQuality(() => problemResponse(401, 'UNAUTHENTICATED'));
    const { router } = renderAdmin('/quality');

    expect(await screen.findByRole('heading', { name: copy.signInTitle })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
  });
});
