import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copy } from '../copy';
import { forgetLearnerQuery, lastLearnerQuery, rememberLearnerQuery } from '../learners';
import { adminMeKey } from '../session';
import { emptyResponse, meResponse, problemResponse, renderAdmin, requestUrl } from './render';

afterEach(() => {
  forgetLearnerQuery();
  vi.unstubAllGlobals();
});

describe('sign out', () => {
  it('posts logout, clears the cached admin, and returns to the login page', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      if (url === '/v1/admin/auth/me') return Promise.resolve(meResponse(['owner']));
      if (url === '/v1/admin/auth/logout' && init?.method === 'POST') {
        return Promise.resolve(emptyResponse(204));
      }
      return Promise.resolve(problemResponse(500, 'INTERNAL'));
    });
    vi.stubGlobal('fetch', fetchMock);

    rememberLearnerQuery('rina@example.com');
    const { router, queryClient } = renderAdmin('/');
    expect(await screen.findByRole('button', { name: copy.signOut })).toBeTruthy();
    expect(queryClient.getQueryData(adminMeKey)).toMatchObject({ roles: ['owner'] });

    fireEvent.click(screen.getByRole('button', { name: copy.signOut }));

    expect(await screen.findByRole('heading', { name: copy.signInTitle })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
    expect(queryClient.getQueryData(adminMeKey)).toBeUndefined();
    expect(lastLearnerQuery()).toBeNull();

    const logoutCall = fetchMock.mock.calls.find(
      (call) => requestUrl(call[0] as RequestInfo) === '/v1/admin/auth/logout',
    );
    expect(logoutCall).toBeDefined();
    expect((logoutCall?.[1] as RequestInit).method).toBe('POST');
    expect((logoutCall?.[1] as RequestInit).credentials).toBe('include');
    expect(new Headers((logoutCall?.[1] as RequestInit).headers).get('x-boro-admin')).toBe('1');
  });

  it('stays signed in when logout fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url === '/v1/admin/auth/me') return Promise.resolve(meResponse());
        return Promise.resolve(problemResponse(500, 'INTERNAL'));
      }),
    );
    rememberLearnerQuery('rina@example.com');
    const { router } = renderAdmin('/');
    fireEvent.click(await screen.findByRole('button', { name: copy.signOut }));

    expect(await screen.findByRole('button', { name: copy.signOut })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/');
    expect(lastLearnerQuery()).toBe('rina@example.com');
  });
});
