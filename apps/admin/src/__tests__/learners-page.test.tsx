import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copy } from '../copy';
import { forgetLearnerQuery, formatLearnerTime } from '../learners';
import { meResponse, problemResponse, renderAdmin, requestUrl } from './render';

const LEARNER_ID = '01900000-0000-7000-8000-0000000000c1';
const OTHER_ID = '01900000-0000-7000-8000-0000000000c2';

afterEach(() => {
  forgetLearnerQuery();
  vi.unstubAllGlobals();
});

function expectNoQueryInLocation(location: {
  readonly search: unknown;
  readonly href: string;
}): void {
  expect(location.search).toEqual({});
  expect(location.href).not.toContain('q=');
}

function hit(
  overrides: Partial<{
    id: string;
    displayName: string;
    username: string | null;
    emailMasked: string | null;
    isGuest: boolean;
    status: 'active' | 'suspended' | 'deleted';
    createdAt: string;
    lastActiveAt: string | null;
  }> = {},
): Record<string, unknown> {
  return {
    id: LEARNER_ID,
    displayName: 'Rina',
    username: 'rina',
    emailMasked: 'r***@example.com',
    isGuest: false,
    status: 'active',
    createdAt: '2026-01-02T03:04:05.000Z',
    lastActiveAt: '2026-11-19T18:04:05.000Z',
    ...overrides,
  };
}

function detail(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...hit(),
    email: 'rina@example.com',
    level: { band: 'beginner', subLevel: 4 },
    totals: { xp: 1200, pearls: 40, lessonsCompleted: 18, openMistakes: 6 },
    streak: { current: 5, longest: 11, lastActiveDate: '2026-11-19' },
    forest: { trees: 3, maturedWords: 27 },
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function stubLearners(onLearners: (url: string) => Response): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = requestUrl(input);
    if (url === '/v1/admin/auth/me') return Promise.resolve(meResponse(['owner']));
    if (url.startsWith('/v1/admin/learners')) return Promise.resolve(onLearners(url));
    return Promise.resolve(problemResponse(500, 'INTERNAL'));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function learnerCalls(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls
    .map((call) => requestUrl(call[0] as RequestInfo | URL))
    .filter((url) => url.startsWith('/v1/admin/learners'));
}

async function searchFor(value: string): Promise<void> {
  const field = await screen.findByLabelText(copy.learnersQuery);
  fireEvent.change(field, { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: copy.learnersSearch }));
}

describe('learner support screen', () => {
  it('says what the box matches, and that a guest is found only by id', async () => {
    stubLearners(() => jsonResponse({ data: [] }));
    renderAdmin('/learners');

    const field = await screen.findByLabelText(copy.learnersQuery);
    expect(copy.learnersQuery).toMatch(/id.*email.*username/);
    const help = document.getElementById(field.getAttribute('aria-describedby') ?? '');
    expect(help?.textContent).toBe(copy.learnersQueryHelp);
    expect(copy.learnersQueryHelp).toMatch(/guest can only be found by id/);
  });

  it('renders hits only after Search, and a row opens the summary', async () => {
    const createdAt = '2026-01-02T03:04:05.000Z';
    const lastActiveAt = '2026-11-19T18:04:05.000Z';
    const fetchMock = stubLearners((url) => {
      const path = new URL(url, 'http://admin.test').pathname;
      if (path === `/v1/admin/learners/${LEARNER_ID}`) return jsonResponse(detail());
      return jsonResponse({
        data: [
          hit({ createdAt, lastActiveAt }),
          hit({
            id: OTHER_ID,
            displayName: '',
            username: null,
            emailMasked: null,
            isGuest: true,
            status: 'suspended',
            createdAt: '2026-03-04T05:06:07.000Z',
            lastActiveAt: null,
          }),
        ],
      });
    });

    const { router } = renderAdmin('/learners');
    const field = await screen.findByLabelText(copy.learnersQuery);
    fireEvent.change(field, { target: { value: '  rina  ' } });
    expect(learnerCalls(fetchMock)).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: copy.learnersSearch }));

    expect(await screen.findByRole('link', { name: 'Rina' })).toBeTruthy();
    expect(screen.getByRole('table', { name: copy.learnersTitle })).toBeTruthy();
    for (const header of [
      copy.learnersName,
      copy.learnersUsername,
      copy.learnersEmail,
      copy.learnersAccount,
      copy.learnersStatus,
      copy.learnersJoined,
      copy.learnersLastActive,
    ]) {
      expect(screen.getByRole('columnheader', { name: header })).toBeTruthy();
    }
    expect(screen.getByText('rina')).toBeTruthy();
    expect(screen.getByText('r***@example.com')).toBeTruthy();
    expect(screen.getByText(copy.learnersGuest)).toBeTruthy();
    expect(screen.getByRole('cell', { name: copy.learnersAccount })).toBeTruthy();
    expect(screen.getByText('active')).toBeTruthy();
    expect(screen.getByText('suspended')).toBeTruthy();
    expect(screen.getByText(formatLearnerTime(createdAt))).toBeTruthy();
    expect(screen.getByText(formatLearnerTime(lastActiveAt))).toBeTruthy();
    expect(screen.getAllByText(copy.learnersNone)).toHaveLength(4);
    expect((field as HTMLInputElement).value).toBe('rina');
    expectNoQueryInLocation(router.state.location);

    const [url, init] = fetchMock.mock.calls.find(
      (call) => requestUrl(call[0] as RequestInfo | URL) === '/v1/admin/learners/search',
    ) as [RequestInfo, RequestInit];
    expect(requestUrl(url)).toBe('/v1/admin/learners/search');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ q: 'rina' }));
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('x-boro-admin')).toBe('1');

    fireEvent.click(screen.getByText('rina'));

    expect(await screen.findByText('rina@example.com')).toBeTruthy();
    expect(router.state.location.pathname).toBe(`/learners/${LEARNER_ID}`);
    expectNoQueryInLocation(router.state.location);
    expect(screen.getByRole('heading', { name: copy.learnersAccount })).toBeTruthy();
    expect(screen.getByRole('heading', { name: copy.learnersLevel })).toBeTruthy();
    expect(screen.getByRole('heading', { name: copy.learnersTotals })).toBeTruthy();
    expect(screen.getByRole('heading', { name: copy.learnersStreak })).toBeTruthy();
    expect(screen.getByRole('heading', { name: copy.learnersForest })).toBeTruthy();
    expect(screen.getByText('beginner')).toBeTruthy();
    expect(screen.getByText('4')).toBeTruthy();
    expect(screen.getByText('1200')).toBeTruthy();
    expect(screen.getByText('40')).toBeTruthy();
    expect(screen.getByText('18')).toBeTruthy();
    expect(screen.getByText('6')).toBeTruthy();
    expect(screen.getByText('5')).toBeTruthy();
    expect(screen.getByText('11')).toBeTruthy();
    expect(screen.getByText('2026-11-19')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('27')).toBeTruthy();
    expect(screen.getByText(copy.learnersNo)).toBeTruthy();
    expect(screen.getByText(copy.learnersUnavailable)).toBeTruthy();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      copy.signOut,
    ]);
    expect(screen.queryByText('r***@example.com')).toBeNull();

    const callsBeforeBack = learnerCalls(fetchMock).length;
    fireEvent.click(screen.getByRole('link', { name: copy.learnersBack }));

    expect(await screen.findByText('r***@example.com')).toBeTruthy();
    expect(screen.queryByText('rina@example.com')).toBeNull();
    expect(learnerCalls(fetchMock)).toHaveLength(callsBeforeBack);
    expect(router.state.location.pathname).toBe('/learners');
    expectNoQueryInLocation(router.state.location);
    expect((screen.getByLabelText(copy.learnersQuery) as HTMLInputElement).value).toBe('rina');
  });

  it('submits the trimmed query when Enter is pressed', async () => {
    const fetchMock = stubLearners(() => jsonResponse({ data: [hit()] }));
    const { router } = renderAdmin('/learners');

    const field = await screen.findByLabelText(copy.learnersQuery);
    fireEvent.change(field, { target: { value: ' rina ' } });
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(await screen.findByRole('link', { name: 'Rina' })).toBeTruthy();
    const searchCall = fetchMock.mock.calls.find(
      (call) => requestUrl(call[0] as RequestInfo | URL) === '/v1/admin/learners/search',
    ) as [RequestInfo, RequestInit];
    expect(searchCall[1].method).toBe('POST');
    expect(searchCall[1].body).toBe(JSON.stringify({ q: 'rina' }));
    expectNoQueryInLocation(router.state.location);
  });

  it('shows an empty line when nothing matches', async () => {
    stubLearners(() => jsonResponse({ data: [] }));
    renderAdmin('/learners');

    await searchFor('zz');

    expect(await screen.findByText(copy.learnersEmpty)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('does not search a query that is too short or too long', async () => {
    const fetchMock = stubLearners(() => jsonResponse({ data: [] }));
    renderAdmin('/learners');

    const field = await screen.findByLabelText(copy.learnersQuery);
    fireEvent.change(field, { target: { value: ' a ' } });
    fireEvent.click(screen.getByRole('button', { name: copy.learnersSearch }));

    expect(screen.getByText(copy.learnersQueryTooShort)).toBeTruthy();
    expect(learnerCalls(fetchMock)).toEqual([]);

    fireEvent.change(field, { target: { value: 'ab' } });
    expect(screen.queryByText(copy.learnersQueryTooShort)).toBeNull();

    fireEvent.change(field, { target: { value: 'x'.repeat(255) } });
    fireEvent.click(screen.getByRole('button', { name: copy.learnersSearch }));
    expect(screen.getByText(copy.learnersQueryTooLong)).toBeTruthy();
    expect(learnerCalls(fetchMock)).toEqual([]);
  });

  it('shows the role message on 403', async () => {
    stubLearners(() => problemResponse(403, 'FORBIDDEN'));
    renderAdmin('/learners');

    await searchFor('rina');

    expect(await screen.findByText(copy.learnersForbidden)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: copy.retry })).toBeNull();
  });

  it('shows the generic error and retries', async () => {
    let attempts = 0;
    stubLearners(() => {
      attempts += 1;
      if (attempts === 1) return problemResponse(500, 'INTERNAL');
      return jsonResponse({ data: [hit()] });
    });
    renderAdmin('/learners');

    await searchFor('rina');

    expect(await screen.findByText(copy.unexpected)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: copy.retry }));
    expect(await screen.findByRole('link', { name: 'Rina' })).toBeTruthy();
    expect(attempts).toBe(2);
  });

  it('sends a 401 from the search to the login page', async () => {
    stubLearners(() => problemResponse(401, 'UNAUTHENTICATED'));
    const { router } = renderAdmin('/learners');

    await searchFor('rina');

    expect(await screen.findByRole('heading', { name: copy.signInTitle })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('shows the not-found line for an unknown learner', async () => {
    const fetchMock = stubLearners(() => problemResponse(404, 'NOT_FOUND'));
    const { router } = renderAdmin(`/learners/${LEARNER_ID}`);

    expect(await screen.findByText(copy.learnersNotFound)).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.retry })).toBeNull();
    expect(screen.queryByText(copy.learnersUnavailable)).toBeNull();
    expectNoQueryInLocation(router.state.location);

    fireEvent.click(screen.getByRole('link', { name: copy.learnersBack }));
    expect(await screen.findByLabelText(copy.learnersQuery)).toBeTruthy();
    expect(router.state.location.pathname).toBe('/learners');
    expectNoQueryInLocation(router.state.location);
    expect((screen.getByLabelText(copy.learnersQuery) as HTMLInputElement).value).toBe('');
    expect(learnerCalls(fetchMock).some((url) => url.endsWith('/search'))).toBe(false);
  });

  it('shows the role message on a 403 detail', async () => {
    stubLearners(() => problemResponse(403, 'FORBIDDEN'));
    renderAdmin(`/learners/${LEARNER_ID}`);

    expect(await screen.findByText(copy.learnersForbidden)).toBeTruthy();
    expect(screen.queryByText(copy.learnersNotFound)).toBeNull();
    expect(screen.queryByRole('button', { name: copy.retry })).toBeNull();
  });

  it('sends a 401 from the detail to the login page', async () => {
    stubLearners(() => problemResponse(401, 'UNAUTHENTICATED'));
    const { router } = renderAdmin(`/learners/${LEARNER_ID}`);

    expect(await screen.findByRole('heading', { name: copy.signInTitle })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('starts from an empty box and does not read a query out of the url', async () => {
    const fetchMock = stubLearners(() => jsonResponse({ data: [hit()] }));
    const { router } = renderAdmin('/learners?q=rina@example.com');

    const field = await screen.findByLabelText(copy.learnersQuery);
    expect((field as HTMLInputElement).value).toBe('');
    expect(screen.queryByRole('table')).toBeNull();
    expect(learnerCalls(fetchMock)).toEqual([]);
    expect(router.state.location.href).not.toContain('learners/search');
  });
});
