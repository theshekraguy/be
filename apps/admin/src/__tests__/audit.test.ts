import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  auditPageQuery,
  auditSearch,
  auditShortId,
  fetchAudit,
  formatAuditEntity,
  formatAuditJson,
  formatAuditTime,
} from '../audit';
import { problemResponse, requestUrl } from './render';

const ACTOR_ID = '01900000-0000-7000-8000-0000000000a1';
const ENTITY_ID = '01900000-0000-7000-8000-0000000000b2';

const ENTRY = {
  id: '01900000-0000-7000-8000-0000000000c3',
  at: '2026-11-19T18:04:05.000Z',
  actorId: ACTOR_ID,
  action: 'admin.login',
  entityType: 'user',
  entityId: ENTITY_ID,
  before: null,
  after: { ok: true },
  ip: '203.0.113.8',
};

afterEach(() => {
  vi.unstubAllGlobals();
});

function auditResponse(data: unknown[], nextCursor: string | null): Response {
  return new Response(JSON.stringify({ data, nextCursor }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

/** `ReturnType<typeof vi.fn>` so a call tuple can be read the way `api.test.ts` reads one. */
function stubFetch(response: Response): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(() => Promise.resolve(response));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('auditSearch', () => {
  it('trims, omits empty fields, and keeps the filter order', () => {
    expect(
      auditSearch({
        actorId: `  ${ACTOR_ID}  `,
        action: ' admin.login ',
        entityType: '',
        entityId: '   ',
      }),
    ).toEqual({ ok: true, query: `actorId=${ACTOR_ID}&action=admin.login` });

    expect(
      auditSearch({ actorId: ' ', action: '', entityType: ' word ', entityId: ENTITY_ID }),
    ).toEqual({ ok: true, query: `entityType=word&entityId=${ENTITY_ID}` });

    expect(auditSearch({ actorId: '', action: ' ', entityType: '', entityId: '' })).toEqual({
      ok: true,
      query: '',
    });
  });

  it('encodes characters that are not safe in a query string', () => {
    expect(
      auditSearch({ actorId: '', action: 'a b', entityType: 'word/unit', entityId: '' }),
    ).toEqual({ ok: true, query: 'action=a+b&entityType=word%2Funit' });
  });

  it('rejects a non-UUID actor or entity id and does not build a query', () => {
    expect(
      auditSearch({
        actorId: 'not-a-uuid',
        action: ' admin.login ',
        entityType: 'word',
        entityId: '123',
      }),
    ).toEqual({ ok: false, fields: ['actorId', 'entityId'] });

    expect(
      auditSearch({ actorId: ACTOR_ID, action: '', entityType: '', entityId: 'nope' }),
    ).toEqual({ ok: false, fields: ['entityId'] });
  });
});

describe('auditPageQuery', () => {
  it('appends an encoded cursor and leaves the first page untouched', () => {
    expect(auditPageQuery('', undefined)).toBe('');
    expect(auditPageQuery('action=admin.login', '')).toBe('action=admin.login');
    expect(auditPageQuery('action=admin.login&entityType=word', 'a b/c')).toBe(
      'action=admin.login&entityType=word&cursor=a+b%2Fc',
    );
  });
});

describe('formatAuditTime', () => {
  it('formats the instant in the local zone as YYYY-MM-DD HH:mm:ss', () => {
    const iso = '2026-06-15T18:04:05.000Z';
    const date = new Date(iso);
    const pad = (n: number): string => String(n).padStart(2, '0');
    expect(formatAuditTime(iso)).toBe(
      `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
    );
    expect(formatAuditTime(iso)).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });

  it('returns an unparseable value unchanged', () => {
    expect(formatAuditTime('not-a-time')).toBe('not-a-time');
  });
});

describe('formatAuditEntity', () => {
  it('joins the type and id, and returns null when both are missing', () => {
    expect(formatAuditEntity(null, null)).toBeNull();
    expect(formatAuditEntity('word', null)).toBe('word');
    expect(formatAuditEntity(null, ENTITY_ID)).toBe(ENTITY_ID);
    expect(formatAuditEntity('word', ENTITY_ID)).toBe(`word ${ENTITY_ID}`);
  });
});

describe('formatAuditJson', () => {
  it('pretty-prints a value and treats a missing side as empty', () => {
    expect(formatAuditJson(null)).toBeNull();
    expect(formatAuditJson(undefined)).toBeNull();
    expect(formatAuditJson({ gloss: 'river' })).toBe('{\n  "gloss": "river"\n}');
  });
});

describe('fetchAudit', () => {
  it('requests the list with the cookie and parses the body', async () => {
    const fetchMock = stubFetch(auditResponse([ENTRY], null));

    const page = await fetchAudit('action=admin.login');

    expect(page.data[0]?.action).toBe('admin.login');
    expect(page.nextCursor).toBeNull();
    const [url, init] = fetchMock.mock.calls[0] as [RequestInfo, RequestInit];
    expect(requestUrl(url)).toBe('/v1/admin/audit?action=admin.login');
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('x-boro-admin')).toBe('1');
  });

  it('omits the question mark when there is no query', async () => {
    const fetchMock = stubFetch(auditResponse([], null));

    const page = await fetchAudit('');

    expect(page.data).toEqual([]);
    expect(requestUrl(fetchMock.mock.calls[0]?.[0] as RequestInfo)).toBe('/v1/admin/audit');
  });

  it('rejects a body that is not the audit list', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(problemResponse(200, 'INTERNAL'))),
    );
    // 200 with a problem body still fails the list schema.
    await expect(fetchAudit('')).rejects.toThrow();
  });
});

describe('auditShortId', () => {
  it('keeps the random tail of a UUIDv7, not its shared timestamp head', () => {
    expect(auditShortId('01900000-0000-7000-8000-0000000000a1')).toBe('…000000a1');
    expect(auditShortId('01900000-0000-7000-8000-0000000000a1')).not.toBe(
      auditShortId('01900000-0000-7000-8000-0000000000b2'),
    );
  });
});
