import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatAuditJson, formatAuditTime } from '../audit';
import { copy } from '../copy';
import { meResponse, problemResponse, renderAdmin, requestUrl } from './render';

const ACTOR_ID = '01900000-0000-7000-8000-0000000000a1';
const ENTITY_ID = '01900000-0000-7000-8000-0000000000b2';
const ENTRY_A = '01900000-0000-7000-8000-0000000000c3';
const ENTRY_B = '01900000-0000-7000-8000-0000000000d4';

afterEach(() => {
  vi.unstubAllGlobals();
});

function entry(
  overrides: Partial<{
    id: string;
    at: string;
    actorId: string | null;
    action: string;
    entityType: string | null;
    entityId: string | null;
    before: unknown;
    after: unknown;
    ip: string | null;
  }> = {},
): Record<string, unknown> {
  return {
    id: ENTRY_A,
    at: '2026-11-19T18:04:05.000Z',
    actorId: ACTOR_ID,
    action: 'admin.login',
    entityType: 'user',
    entityId: ENTITY_ID,
    before: { role: 'owner' },
    after: { role: 'admin' },
    ip: '203.0.113.8',
    ...overrides,
  };
}

function auditJson(data: readonly Record<string, unknown>[], nextCursor: string | null): Response {
  return new Response(JSON.stringify({ data, nextCursor }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function stubAudit(onAudit: (url: string) => Response): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = requestUrl(input);
    if (url === '/v1/admin/auth/me') return Promise.resolve(meResponse(['owner']));
    if (url.startsWith('/v1/admin/audit')) return Promise.resolve(onAudit(url));
    return Promise.resolve(problemResponse(500, 'INTERNAL'));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function auditCalls(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls
    .map((call) => requestUrl(call[0] as RequestInfo | URL))
    .filter((url) => url.startsWith('/v1/admin/audit'));
}

describe('audit log screen', () => {
  it('renders a page in the order the API returned it', async () => {
    const newer = entry({
      id: ENTRY_A,
      action: 'word.publish',
      at: '2026-11-19T18:04:05.000Z',
    });
    const older = entry({
      id: ENTRY_B,
      action: 'admin.login',
      at: '2026-11-19T18:00:00.000Z',
    });
    const fetchMock = stubAudit(() => auditJson([newer, older], null));

    renderAdmin('/audit');

    const first = await screen.findByText('word.publish');
    const second = screen.getByText('admin.login');
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);

    expect(screen.getByRole('heading', { name: copy.auditTitle })).toBeTruthy();
    expect(screen.getByRole('table', { name: copy.auditTitle })).toBeTruthy();
    for (const header of [
      copy.auditTime,
      copy.auditAction,
      copy.auditActorId,
      copy.auditEntity,
      copy.auditIp,
    ]) {
      expect(screen.getByRole('columnheader', { name: header })).toBeTruthy();
    }
    expect(screen.getByText(formatAuditTime(String(newer.at)))).toBeTruthy();
    // Ids are shortened in the row; the full id is on hover (see the id test below).
    expect(screen.getAllByText(`…${ACTOR_ID.slice(-8)}`)).toHaveLength(2);
    expect(screen.getAllByText(`user …${ENTITY_ID.slice(-8)}`)).toHaveLength(2);
    expect(screen.getAllByText('203.0.113.8')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: copy.auditLoadMore })).toBeNull();

    const [url, init] = fetchMock.mock.calls.find(
      (call) => requestUrl(call[0] as RequestInfo | URL) === '/v1/admin/audit',
    ) as [RequestInfo, RequestInit];
    expect(requestUrl(url)).toBe('/v1/admin/audit');
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('x-boro-admin')).toBe('1');
  });

  it('appends the next page and hides Load more when the cursor runs out', async () => {
    const cursor = 'eyJwYWdlIjoyfQ';
    const fetchMock = stubAudit((url) => {
      const page = new URL(url, 'http://admin.test').searchParams.get('cursor');
      if (page === null) {
        return auditJson([entry({ id: ENTRY_A, action: 'word.publish' })], cursor);
      }
      return auditJson([entry({ id: ENTRY_B, action: 'admin.login' })], null);
    });

    renderAdmin('/audit');

    expect(await screen.findByText('word.publish')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: copy.auditLoadMore }));

    const second = await screen.findByText('admin.login');
    const first = screen.getByText('word.publish');
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(screen.queryByRole('button', { name: copy.auditLoadMore })).toBeNull();

    const urls = auditCalls(fetchMock).map((url) => new URL(url, 'http://admin.test'));
    expect(urls[0]?.searchParams.get('cursor')).toBeNull();
    expect(urls.some((url) => url.searchParams.get('cursor') === cursor)).toBe(true);
  });

  it('shows the role message on 403', async () => {
    stubAudit(() => problemResponse(403, 'FORBIDDEN'));
    renderAdmin('/audit');

    expect(await screen.findByText(copy.auditForbidden)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: copy.retry })).toBeNull();
    expect(screen.queryByRole('button', { name: copy.auditLoadMore })).toBeNull();
  });

  it('expands a row to before and after, with a dash for a null side', async () => {
    const after = { gloss: 'river' };
    stubAudit(() =>
      auditJson(
        [
          entry({
            actorId: null,
            entityType: null,
            entityId: null,
            ip: null,
            before: null,
            after,
          }),
        ],
        null,
      ),
    );
    renderAdmin('/audit');

    expect(await screen.findByText('admin.login')).toBeTruthy();
    expect(screen.getAllByRole('cell', { name: copy.auditNone })).toHaveLength(3);
    expect(document.querySelector('pre')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: copy.auditExpand }));

    expect(screen.getByText(copy.auditBefore)).toBeTruthy();
    expect(screen.getByText(copy.auditAfter)).toBeTruthy();
    const pres = [...document.querySelectorAll('pre')].map((node) => node.textContent?.trim());
    expect(pres).toEqual([copy.auditNone, formatAuditJson(after)]);

    fireEvent.click(screen.getByRole('button', { name: copy.auditCollapse }));
    expect(document.querySelector('pre')).toBeNull();
  });

  it('shows an empty line when the log has no rows', async () => {
    stubAudit(() => auditJson([], null));
    renderAdmin('/audit');

    expect(await screen.findByText(copy.auditEmpty)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: copy.auditLoadMore })).toBeNull();
  });

  it('applies trimmed filters and clears them back to the full list', async () => {
    const fetchMock = stubAudit((url) => {
      const action = new URL(url, 'http://admin.test').searchParams.get('action');
      if (action === 'word.publish') {
        return auditJson([entry({ id: ENTRY_B, action: 'word.publish' })], null);
      }
      return auditJson([entry({ id: ENTRY_A, action: 'admin.login' })], null);
    });
    renderAdmin('/audit');
    expect(await screen.findByText('admin.login')).toBeTruthy();

    fireEvent.change(screen.getByLabelText(copy.auditActorId), {
      target: { value: ` ${ACTOR_ID} ` },
    });
    fireEvent.change(screen.getByLabelText(copy.auditAction), {
      target: { value: ' word.publish ' },
    });
    fireEvent.change(screen.getByLabelText(copy.auditEntityType), { target: { value: ' word ' } });
    fireEvent.change(screen.getByLabelText(copy.auditEntityId), { target: { value: ENTITY_ID } });
    fireEvent.click(screen.getByRole('button', { name: copy.auditApply }));

    expect(await screen.findByText('word.publish')).toBeTruthy();
    expect(screen.queryByText('admin.login')).toBeNull();
    const filtered = auditCalls(fetchMock).map((url) => new URL(url, 'http://admin.test'));
    expect(
      filtered.some(
        (url) =>
          url.searchParams.get('actorId') === ACTOR_ID &&
          url.searchParams.get('action') === 'word.publish' &&
          url.searchParams.get('entityType') === 'word' &&
          url.searchParams.get('entityId') === ENTITY_ID &&
          url.searchParams.get('cursor') === null,
      ),
    ).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: copy.auditClear }));
    expect(await screen.findByText('admin.login')).toBeTruthy();
    expect(screen.queryByText('word.publish')).toBeNull();
    expect((screen.getByLabelText(copy.auditAction) as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText(copy.auditActorId) as HTMLInputElement).value).toBe('');
  });

  it('rejects a non-UUID id without sending it', async () => {
    const fetchMock = stubAudit(() => auditJson([entry()], null));
    renderAdmin('/audit');
    expect(await screen.findByText('admin.login')).toBeTruthy();

    fireEvent.change(screen.getByLabelText(copy.auditActorId), { target: { value: 'nope' } });
    fireEvent.change(screen.getByLabelText(copy.auditEntityId), { target: { value: 'also-nope' } });
    fireEvent.click(screen.getByRole('button', { name: copy.auditApply }));

    expect(screen.getAllByText(copy.auditInvalidId)).toHaveLength(2);
    expect(screen.getByText('admin.login')).toBeTruthy();
    expect(auditCalls(fetchMock).some((url) => url.includes('nope'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: copy.auditClear }));
    expect(screen.queryByText(copy.auditInvalidId)).toBeNull();
    expect((screen.getByLabelText(copy.auditActorId) as HTMLInputElement).value).toBe('');
  });

  it('shows the generic error and retries', async () => {
    let attempts = 0;
    stubAudit(() => {
      attempts += 1;
      if (attempts === 1) return problemResponse(500, 'INTERNAL');
      return auditJson([entry({ action: 'admin.login' })], null);
    });
    renderAdmin('/audit');

    expect(await screen.findByText(copy.unexpected)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: copy.retry }));
    expect(await screen.findByText('admin.login')).toBeTruthy();
    expect(attempts).toBe(2);
  });

  it('sends a 401 from the audit list to the login page', async () => {
    stubAudit(() => problemResponse(401, 'UNAUTHENTICATED'));
    const { router } = renderAdmin('/audit');

    expect(await screen.findByRole('heading', { name: copy.signInTitle })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('shortens ids to their random tail in the row, keeps them whole on hover, and shows them whole when expanded', async () => {
    stubAudit(() => auditJson([entry({ action: 'word.approve', entityType: 'word' })], null));
    renderAdmin('/audit');

    expect(await screen.findByText('word.approve')).toBeTruthy();
    const actor = screen.getByText(`…${ACTOR_ID.slice(-8)}`);
    expect(actor.closest('[title]')?.getAttribute('title')).toBe(ACTOR_ID);
    const entity = screen.getByText(`word …${ENTITY_ID.slice(-8)}`);
    expect(entity.closest('[title]')?.getAttribute('title')).toBe(`word ${ENTITY_ID}`);
    expect(screen.queryByText(ACTOR_ID)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: copy.auditExpand }));
    expect(screen.getByText(ACTOR_ID)).toBeTruthy();
    expect(screen.getByText(ENTITY_ID)).toBeTruthy();
  });
});
