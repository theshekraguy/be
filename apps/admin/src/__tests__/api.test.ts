import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminMeResponse } from '@boro/schemas';
import { AdminApiError, adminFetch } from '../api';
import { ADMIN_USER_ID, emptyResponse, meResponse, problemResponse, requestUrl } from './render';

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(response: Response | (() => Response)): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(() =>
    Promise.resolve(typeof response === 'function' ? response() : response),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('adminFetch', () => {
  it('sends the CSRF header and the cookie, and Zod-parses a success body', async () => {
    const fetchMock = stubFetch(meResponse(['owner', 'content_editor']));

    const me = await adminFetch('/v1/admin/auth/me', { schema: AdminMeResponse });

    expect(me).toEqual({
      userId: ADMIN_USER_ID,
      roles: ['owner', 'content_editor'],
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [RequestInfo, RequestInit];
    expect(requestUrl(url)).toBe('/v1/admin/auth/me');
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('x-boro-admin')).toBe('1');
    expect(init.method).toBeUndefined();
    expect(new Headers(init.headers).has('content-type')).toBe(false);
    expect(init).not.toHaveProperty('schema');
  });

  it('forces the CSRF header over a caller value and adds JSON content-type for a string body', async () => {
    const fetchMock = stubFetch(emptyResponse(204));

    await adminFetch('/v1/admin/auth/login', {
      method: 'POST',
      body: '{"email":"a@b.co","password":"secret"}',
      headers: { 'x-boro-admin': '0', 'content-type': 'application/json' },
    });

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(init.credentials).toBe('include');
    expect(init.method).toBe('POST');
    expect(headers.get('x-boro-admin')).toBe('1');
    expect(headers.get('content-type')).toBe('application/json');
    expect(init.body).toBe('{"email":"a@b.co","password":"secret"}');
  });

  it('parses a problem+json error into status and code, and keeps the HTTP status', async () => {
    stubFetch(problemResponse(401, 'CREDENTIALS_INVALID'));

    const err = await adminFetch('/v1/admin/auth/login', { method: 'POST', body: '{}' }).catch(
      (caught: unknown) => caught,
    );

    expect(err).toBeInstanceOf(AdminApiError);
    expect(err).toMatchObject({ status: 401, code: 'CREDENTIALS_INVALID' });
    expect((err as AdminApiError).message).toBe('CREDENTIALS_INVALID');
    expect((err as AdminApiError).fields).toEqual([]);
  });

  it('keeps the field-level codes of a problem', async () => {
    const fields = [{ path: 'ipaUs', code: 'ipa_missing' }];
    stubFetch(problemResponse(422, 'WORD_NOT_READY', fields));
    const err = await adminFetch('/v1/admin/words/x/approve', { method: 'POST', body: '{}' }).catch(
      (caught: unknown) => caught,
    );
    expect(err).toMatchObject({ status: 422, code: 'WORD_NOT_READY', fields });
  });

  it('uses INTERNAL when the error body is not problem+json', async () => {
    stubFetch(new Response('nope', { status: 502 }));
    const text = await adminFetch('/v1/admin/auth/me').catch((caught: unknown) => caught);
    expect(text).toMatchObject({ status: 502, code: 'INTERNAL' });

    stubFetch(new Response('', { status: 429 }));
    const empty = await adminFetch('/v1/admin/auth/me').catch((caught: unknown) => caught);
    expect(empty).toMatchObject({ status: 429, code: 'INTERNAL' });
  });

  it('rejects a success body that does not match the schema', async () => {
    stubFetch(new Response(JSON.stringify({ userId: 'nope' }), { status: 200 }));
    await expect(adminFetch('/v1/admin/auth/me', { schema: AdminMeResponse })).rejects.toThrow();
  });
});
