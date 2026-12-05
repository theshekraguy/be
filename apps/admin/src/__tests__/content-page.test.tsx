import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTENT_SEARCH_MAX, CONTENT_STATUS_FILTERS, formatContentUpdated } from '../content';
import { copy, wordsGap } from '../copy';
import { meResponse, problemResponse, renderAdmin, requestUrl } from './render';

const ID_A = '01900000-0000-7000-8000-0000000000c3';
const ID_B = '01900000-0000-7000-8000-0000000000d4';
const ID_C = '01900000-0000-7000-8000-0000000000e5';
const ID_D = '01900000-0000-7000-8000-0000000000f6';
const ISO = '2026-11-19T18:04:05.000Z';

afterEach(() => {
  vi.unstubAllGlobals();
});

function item(
  overrides: Partial<{
    kind: string;
    id: string;
    label: string;
    status: string;
    updatedAt: string;
  }> = {},
): Record<string, unknown> {
  return {
    kind: 'unit',
    id: ID_A,
    label: 'river-unit',
    status: 'draft',
    updatedAt: ISO,
    ...overrides,
  };
}

function listJson(data: readonly Record<string, unknown>[], nextCursor: string | null): Response {
  return new Response(JSON.stringify({ data, nextCursor }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

/** AQ24: a lesson going live reports its frozen version; every other move reports null. */
function statusJson(kind: string, id: string, status: string): Response {
  const publishedVersion = kind === 'lesson' && status === 'live' ? 1 : null;
  return new Response(JSON.stringify({ kind, id, status, publishedVersion }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function stubContent(onContent: (url: string) => Response): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = requestUrl(input);
    if (url === '/v1/admin/auth/me') return Promise.resolve(meResponse(['owner']));
    if (url.startsWith('/v1/admin/content')) return Promise.resolve(onContent(url));
    return Promise.resolve(problemResponse(500, 'INTERNAL'));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function contentUrls(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls
    .map((call) => requestUrl(call[0] as RequestInfo | URL))
    .filter((url) => url.startsWith('/v1/admin/content'));
}

function listUrls(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return contentUrls(fetchMock).filter((url) => !url.includes('/status'));
}

function statusInits(fetchMock: ReturnType<typeof vi.fn>): RequestInit[] {
  return fetchMock.mock.calls
    .filter((call) => requestUrl(call[0] as RequestInfo | URL).includes('/status'))
    .map((call) => call[1] as RequestInit);
}

describe('content status screen', () => {
  it('renders a page in the order the API returned it, with the moves for each status', async () => {
    const newer = item({ id: ID_A, label: 'newer-unit', status: 'draft', updatedAt: ISO });
    const review = item({
      id: ID_B,
      label: 'review-unit',
      status: 'in_review',
      updatedAt: '2026-11-19T18:00:00.000Z',
    });
    const live = item({
      id: ID_C,
      label: 'live-unit',
      status: 'live',
      updatedAt: '2026-11-19T17:00:00.000Z',
    });
    const archived = item({
      id: ID_D,
      label: 'old-unit',
      status: 'archived',
      updatedAt: '2026-11-19T16:00:00.000Z',
    });
    const fetchMock = stubContent(() => listJson([newer, review, live, archived], null));

    renderAdmin('/content');

    const first = await screen.findByText('newer-unit');
    const second = screen.getByText('review-unit');
    const third = screen.getByText('live-unit');
    const fourth = screen.getByText('old-unit');
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(second.compareDocumentPosition(third) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(third.compareDocumentPosition(fourth) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);

    expect(screen.getByRole('heading', { name: copy.contentTitle })).toBeTruthy();
    expect(screen.getByRole('table', { name: copy.contentTitle })).toBeTruthy();
    for (const header of [copy.contentLabel, copy.contentStatus, copy.contentUpdated]) {
      expect(screen.getByRole('columnheader', { name: header })).toBeTruthy();
    }
    for (const kind of [copy.contentKind.unit, copy.contentKind.lesson, copy.contentKind.word]) {
      expect(screen.getByRole('button', { name: kind })).toBeTruthy();
    }
    for (const filter of CONTENT_STATUS_FILTERS) {
      expect(screen.getByRole('option', { name: filter })).toBeTruthy();
    }
    expect((screen.getByLabelText(copy.contentStatus) as HTMLSelectElement).value).toBe('all');
    expect(screen.getByText(formatContentUpdated(ISO))).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.contentLoadMore })).toBeNull();

    const draftRow = within(screen.getByRole('row', { name: /newer-unit/ }));
    expect(draftRow.getByRole('button', { name: copy.contentSendToReview })).toBeTruthy();
    expect(draftRow.queryByRole('button', { name: copy.contentApprove })).toBeNull();
    const reviewRow = within(screen.getByRole('row', { name: /review-unit/ }));
    expect(reviewRow.getByRole('button', { name: copy.contentApprove })).toBeTruthy();
    expect(reviewRow.getByRole('button', { name: copy.contentBackToDraft })).toBeTruthy();
    expect(
      within(screen.getByRole('row', { name: /live-unit/ })).getByRole('button', {
        name: copy.contentArchive,
      }),
    ).toBeTruthy();
    expect(
      within(screen.getByRole('row', { name: /old-unit/ })).getByRole('button', {
        name: copy.contentBackToDraft,
      }),
    ).toBeTruthy();

    const [url, init] = fetchMock.mock.calls.find(
      (call) => requestUrl(call[0] as RequestInfo | URL) === '/v1/admin/content?kind=unit',
    ) as [RequestInfo, RequestInit];
    expect(requestUrl(url)).toBe('/v1/admin/content?kind=unit');
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('x-boro-admin')).toBe('1');
  });

  it('appends the next page and hides Load more when the cursor runs out', async () => {
    const cursor = 'eyJwYWdlIjoyfQ';
    const fetchMock = stubContent((url) => {
      const page = new URL(url, 'http://admin.test').searchParams.get('cursor');
      if (page === null) return listJson([item({ id: ID_A, label: 'newer-unit' })], cursor);
      return listJson([item({ id: ID_B, label: 'older-unit' })], null);
    });

    renderAdmin('/content');

    expect(await screen.findByText('newer-unit')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: copy.contentLoadMore }));

    const second = await screen.findByText('older-unit');
    const first = screen.getByText('newer-unit');
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(screen.queryByRole('button', { name: copy.contentLoadMore })).toBeNull();

    const urls = listUrls(fetchMock).map((url) => new URL(url, 'http://admin.test'));
    expect(urls[0]?.searchParams.get('kind')).toBe('unit');
    expect(urls[0]?.searchParams.get('cursor')).toBeNull();
    expect(urls.some((url) => url.searchParams.get('cursor') === cursor)).toBe(true);
  });

  it('filters by kind, status and a search prefix', async () => {
    const fetchMock = stubContent((url) => {
      const params = new URL(url, 'http://admin.test').searchParams;
      if (params.get('kind') === 'lesson') {
        return listJson([item({ kind: 'lesson', id: ID_B, label: 'lesson-row' })], null);
      }
      if (params.get('status') === 'draft' && params.get('q') === 'riv') {
        return listJson([item({ label: 'filtered-unit', status: 'draft' })], null);
      }
      return listJson([item({ label: 'river-unit' })], null);
    });
    const { router } = renderAdmin('/content');
    expect(await screen.findByText('river-unit')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: copy.contentKind.lesson }));
    expect(await screen.findByText('lesson-row')).toBeTruthy();
    expect(screen.queryByText('river-unit')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: copy.contentKind.unit }));
    expect(await screen.findByText('river-unit')).toBeTruthy();

    fireEvent.change(screen.getByLabelText(copy.contentStatus), { target: { value: 'draft' } });
    fireEvent.change(screen.getByLabelText(copy.contentSearch), { target: { value: ' riv ' } });
    expect(await screen.findByText('filtered-unit')).toBeTruthy();
    expect((screen.getByLabelText(copy.contentSearch) as HTMLInputElement).value).toBe(' riv ');
    expect((screen.getByLabelText(copy.contentSearch) as HTMLInputElement).maxLength).toBe(
      CONTENT_SEARCH_MAX,
    );

    const urls = listUrls(fetchMock).map((url) => new URL(url, 'http://admin.test'));
    expect(urls.some((url) => url.searchParams.get('kind') === 'lesson')).toBe(true);
    expect(
      urls.some(
        (url) =>
          url.searchParams.get('kind') === 'unit' &&
          url.searchParams.get('status') === 'draft' &&
          url.searchParams.get('q') === 'riv' &&
          url.searchParams.get('cursor') === null,
      ),
    ).toBe(true);

    const form = document.querySelector('form');
    if (form === null) throw new Error('missing form');
    fireEvent.submit(form);
    expect(router.state.location.pathname).toBe('/content');
    expect(screen.getByText('filtered-unit')).toBeTruthy();
  });

  it('updates the row in place after a move', async () => {
    const fetchMock = stubContent((url) => {
      if (url.includes('/status')) return statusJson('unit', ID_A, 'in_review');
      return listJson([item({ label: 'river-unit', status: 'draft' })], null);
    });
    renderAdmin('/content');

    expect(await screen.findByRole('cell', { name: 'draft' })).toBeTruthy();
    expect(screen.queryByText(copy.contentConfirm)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: copy.contentSendToReview }));

    expect(await screen.findByRole('cell', { name: 'in_review' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.contentSendToReview })).toBeNull();
    expect(screen.getByRole('button', { name: copy.contentApprove })).toBeTruthy();
    expect(screen.getByRole('button', { name: copy.contentBackToDraft })).toBeTruthy();
    expect(screen.getByText(formatContentUpdated(ISO))).toBeTruthy();
    expect(screen.queryByText(copy.contentConfirm)).toBeNull();
    expect(listUrls(fetchMock)).toHaveLength(1);

    const [init] = statusInits(fetchMock);
    expect(init?.method).toBe('PATCH');
    expect(JSON.parse(String(init?.body))).toEqual({ from: 'draft', to: 'in_review' });
    const statusUrl = contentUrls(fetchMock).find((url) => url.includes('/status'));
    expect(statusUrl).toBe(`/v1/admin/content/unit/${ID_A}/status`);
  });

  it('shows the conflict line and refetches when the status is stale', async () => {
    let lists = 0;
    const fetchMock = stubContent((url) => {
      if (url.includes('/status')) return problemResponse(409, 'CONFLICT');
      lists += 1;
      if (lists === 1) return listJson([item({ status: 'draft', label: 'river-unit' })], null);
      return listJson([item({ status: 'in_review', label: 'river-unit' })], null);
    });
    renderAdmin('/content');

    expect(await screen.findByRole('cell', { name: 'draft' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: copy.contentSendToReview }));

    expect(await screen.findByText(copy.contentConflict)).toBeTruthy();
    expect(await screen.findByRole('cell', { name: 'in_review' })).toBeTruthy();
    expect(lists).toBe(2);
    expect(statusInits(fetchMock)).toHaveLength(1);
  });

  it('shows the role message on a 403 and leaves the row', async () => {
    let lists = 0;
    stubContent((url) => {
      if (url.includes('/status')) return problemResponse(403, 'FORBIDDEN');
      lists += 1;
      return listJson([item({ status: 'live', label: 'river-unit' })], null);
    });
    renderAdmin('/content');

    expect(await screen.findByRole('button', { name: copy.contentArchive })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: copy.contentArchive }));

    expect(await screen.findByText(copy.contentForbidden)).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'live' })).toBeTruthy();
    expect(screen.getByRole('button', { name: copy.contentArchive })).toBeTruthy();
    expect(lists).toBe(1);
  });

  it('asks before approving, and cancel sends nothing', async () => {
    const fetchMock = stubContent((url) => {
      if (url.includes('/status')) return statusJson('unit', ID_A, 'live');
      return listJson([item({ status: 'in_review', label: 'river-unit' })], null);
    });
    renderAdmin('/content');

    fireEvent.click(await screen.findByRole('button', { name: copy.contentApprove }));
    expect(screen.getByText(copy.contentConfirm)).toBeTruthy();
    expect(statusInits(fetchMock)).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: copy.contentConfirmCancel }));
    expect(screen.queryByText(copy.contentConfirm)).toBeNull();
    expect(screen.getByRole('button', { name: copy.contentApprove })).toBeTruthy();
    expect(statusInits(fetchMock)).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: copy.contentApprove }));
    fireEvent.click(screen.getByRole('button', { name: copy.contentConfirmDo }));

    expect(await screen.findByRole('cell', { name: 'live' })).toBeTruthy();
    expect(screen.queryByText(copy.contentConfirm)).toBeNull();
    expect(screen.getByRole('button', { name: copy.contentArchive })).toBeTruthy();
    expect(statusInits(fetchMock).map((init) => JSON.parse(String(init.body)))).toEqual([
      { from: 'in_review', to: 'live' },
    ]);
  });

  it('shows a refused move on a 422 and leaves the row', async () => {
    let lists = 0;
    stubContent((url) => {
      if (url.includes('/status')) return problemResponse(422, 'VALIDATION');
      lists += 1;
      return listJson([item({ status: 'draft', label: 'river-unit' })], null);
    });
    renderAdmin('/content');

    fireEvent.click(await screen.findByRole('button', { name: copy.contentSendToReview }));

    expect(await screen.findByText(copy.contentInvalid)).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.retry })).toBeNull();
    expect(screen.getByRole('cell', { name: 'draft' })).toBeTruthy();
    expect(screen.getByRole('button', { name: copy.contentSendToReview })).toBeTruthy();
    expect(lists).toBe(1);
  });

  it('says a word is not ready, and lists what it lacks, when approve meets 09 §4.1', async () => {
    let lists = 0;
    stubContent((url) => {
      if (url.includes('/status')) {
        return problemResponse(422, 'WORD_NOT_READY', [
          { path: 'senses.0.glossBn', code: 'too_few_glosses' },
          { path: 'audio', code: 'word_audio_missing' },
        ]);
      }
      lists += 1;
      return listJson([item({ kind: 'word', status: 'in_review', label: 'reluctant' })], null);
    });
    renderAdmin('/content');

    fireEvent.click(await screen.findByRole('button', { name: copy.contentKind.word }));
    fireEvent.click(await screen.findByRole('button', { name: copy.contentApprove }));
    fireEvent.click(screen.getByRole('button', { name: copy.contentConfirmDo }));

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(copy.wordsNotReady)).toBeTruthy();
    expect(screen.queryByText(copy.unexpected)).toBeNull();
    const list = within(alert).getByRole('list', { name: copy.wordsNotReady });
    expect(Array.from(list.querySelectorAll('li')).map((li) => li.textContent)).toEqual([
      `Sense 1: ${wordsGap.too_few_glosses}`,
      `Word: ${wordsGap.word_audio_missing}`,
    ]);
    expect(screen.getByRole('cell', { name: 'in_review' })).toBeTruthy();
    expect(lists).toBe(2);
  });

  it('says a lesson is not ready when an exercise has nothing to remember', async () => {
    stubContent((url) => {
      if (url.includes('/status')) {
        return problemResponse(422, 'VALIDATION_FAILED', [
          { path: `exercises.${ID_B}`, code: 'exercise_target_missing' },
        ]);
      }
      return listJson([item({ kind: 'lesson', status: 'in_review', label: 'lesson-1' })], null);
    });
    renderAdmin('/content');

    fireEvent.click(await screen.findByRole('button', { name: copy.contentKind.lesson }));
    fireEvent.click(await screen.findByRole('button', { name: copy.contentApprove }));
    fireEvent.click(screen.getByRole('button', { name: copy.contentConfirmDo }));

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(copy.contentLessonNotReady)).toBeTruthy();
    expect(
      within(alert).getByText(
        `${copy.contentExercise} ${ID_B.slice(0, 8)}: ${copy.contentExerciseNoTarget}`,
      ),
    ).toBeTruthy();
  });

  it('shows an empty line when nothing matches', async () => {
    stubContent(() => listJson([], null));
    renderAdmin('/content');

    expect(await screen.findByText(copy.contentEmpty)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: copy.contentLoadMore })).toBeNull();
  });

  it('shows the generic error and retries a failed list', async () => {
    let attempts = 0;
    stubContent(() => {
      attempts += 1;
      if (attempts === 1) return problemResponse(500, 'INTERNAL');
      return listJson([item({ label: 'river-unit' })], null);
    });
    renderAdmin('/content');

    expect(await screen.findByText(copy.unexpected)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: copy.retry }));
    expect(await screen.findByText('river-unit')).toBeTruthy();
    expect(attempts).toBe(2);
  });

  it('sends a 401 from the list to the login page', async () => {
    stubContent(() => problemResponse(401, 'UNAUTHENTICATED'));
    const { router } = renderAdmin('/content');

    expect(await screen.findByRole('heading', { name: copy.signInTitle })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('sends a 401 from a move to the login page', async () => {
    stubContent((url) => {
      if (url.includes('/status')) return problemResponse(401, 'UNAUTHENTICATED');
      return listJson([item()], null);
    });
    const { router } = renderAdmin('/content');

    fireEvent.click(await screen.findByRole('button', { name: copy.contentSendToReview }));

    expect(await screen.findByRole('heading', { name: copy.signInTitle })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
  });
});
