import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copy } from '../copy';
import { emptyResponse, meResponse, problemResponse, renderAdmin, requestUrl } from './render';

afterEach(() => {
  vi.unstubAllGlobals();
});

async function typeLogin(email: string, password: string): Promise<void> {
  fireEvent.change(await screen.findByLabelText(copy.email), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(copy.password), { target: { value: password } });
}

describe('login form', () => {
  it('does not call the API until submit, then opens the dashboard on 204', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, _init?: RequestInit) => {
      const url = requestUrl(input);
      if (url === '/v1/admin/auth/login') return Promise.resolve(emptyResponse(204));
      if (url === '/v1/admin/auth/me') return Promise.resolve(meResponse(['owner']));
      return Promise.resolve(problemResponse(500, 'INTERNAL'));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { router } = renderAdmin('/login');
    expect(await screen.findByRole('heading', { name: copy.signInTitle })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    await typeLogin('ada@example.com', 'correct horse battery');
    fireEvent.click(screen.getByRole('button', { name: copy.signIn }));

    expect(await screen.findByRole('heading', { name: copy.dashboardTitle })).toBeTruthy();
    expect(screen.getByText(`${copy.rolesLabel}: owner`)).toBeTruthy();
    expect(router.state.location.pathname).toBe('/');

    const loginCall = fetchMock.mock.calls.find(
      (call) => requestUrl(call[0] as RequestInfo) === '/v1/admin/auth/login',
    );
    const init = loginCall?.[1] as RequestInit;
    expect(init.credentials).toBe('include');
    expect(init.body).toBe(
      JSON.stringify({ email: 'ada@example.com', password: 'correct horse battery' }),
    );
    expect(requestUrl(loginCall?.[0] as RequestInfo)).not.toContain('horse');
    expect(document.cookie).toBe('');
    expect(screen.queryByDisplayValue('correct horse battery')).toBeNull();
  });

  it('shows the credential error on 401 and stays on the form', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(problemResponse(401, 'CREDENTIALS_INVALID'))),
    );
    const { router } = renderAdmin('/login');
    await typeLogin('ada@example.com', 'wrong');
    fireEvent.click(screen.getByRole('button', { name: copy.signIn }));

    expect(await screen.findByText(copy.wrongCredentials)).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('shows the rate-limit error on 429', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(problemResponse(429, 'RATE_LIMITED'))),
    );
    renderAdmin('/login');
    await typeLogin('ada@example.com', 'wrong');
    fireEvent.click(screen.getByRole('button', { name: copy.signIn }));

    expect(await screen.findByText(copy.tooManyAttempts)).toBeTruthy();
  });

  it('shows a generic error for any other failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(problemResponse(500, 'INTERNAL'))),
    );
    renderAdmin('/login');
    await typeLogin('ada@example.com', 'wrong');
    fireEvent.click(screen.getByRole('button', { name: copy.signIn }));

    expect(await screen.findByText(copy.unexpected)).toBeTruthy();
  });

  it('does not call the API when the email is not a valid address', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderAdmin('/login');
    await typeLogin('not-an-email', 'secret');
    const form = document.getElementById('admin-email')?.closest('form');
    if (form === null || form === undefined) throw new Error('login form missing');
    fireEvent.submit(form);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText(copy.invalidInput)).toBeTruthy();
  });

  it('disables the button while the request is in flight and does not send a second one', async () => {
    let release: (response: Response) => void = () => undefined;
    const fetchMock = vi.fn((input: RequestInfo | URL, _init?: RequestInit) => {
      const url = requestUrl(input);
      if (url === '/v1/admin/auth/login') {
        return new Promise<Response>((resolve) => {
          release = resolve;
        });
      }
      if (url === '/v1/admin/auth/me') return Promise.resolve(meResponse());
      return Promise.resolve(problemResponse(500, 'INTERNAL'));
    });
    vi.stubGlobal('fetch', fetchMock);
    renderAdmin('/login');
    await typeLogin('ada@example.com', 'correct horse battery');

    fireEvent.click(screen.getByRole('button', { name: copy.signIn }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: copy.signIn }).getAttribute('aria-disabled')).toBe(
        'true',
      );
    });
    fireEvent.click(screen.getByRole('button', { name: copy.signIn }));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      release(emptyResponse(204));
    });
    expect(await screen.findByRole('heading', { name: copy.dashboardTitle })).toBeTruthy();
  });
});
