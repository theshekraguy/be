import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { builtBy, copy } from '../copy';
import { SCREENS } from '../screens';
import { createAdminRouter } from '../router';
import { meResponse, problemResponse, renderAdmin, requestUrl } from './render';

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubMe(response: Response): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      if (requestUrl(input) === '/v1/admin/auth/me') return Promise.resolve(response);
      return Promise.resolve(problemResponse(500, 'INTERNAL'));
    }),
  );
}

describe('signed-in layout', () => {
  it('can build the browser router the dev server uses', () => {
    expect(createAdminRouter()).toBeDefined();
  });

  it('sends a 401 to the login page', async () => {
    stubMe(problemResponse(401, 'UNAUTHENTICATED'));
    const { router } = renderAdmin('/');

    expect(await screen.findByRole('heading', { name: copy.signInTitle })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.queryByText(copy.wordsTitle)).toBeNull();
  });

  it('shows the off page when the admin surface 404s', async () => {
    stubMe(problemResponse(404, 'NOT_FOUND'));
    const { router } = renderAdmin('/');

    expect(await screen.findByRole('heading', { name: copy.off })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/');
    expect(screen.queryByRole('button', { name: copy.signOut })).toBeNull();
  });

  it('shows a plain error for any other failure of me', async () => {
    stubMe(problemResponse(500, 'INTERNAL'));
    renderAdmin('/');
    expect(await screen.findByText(copy.unexpected)).toBeTruthy();
  });

  it('shows the signed-in roles and each screen', async () => {
    stubMe(meResponse(['owner', 'content_editor']));
    const { router } = renderAdmin('/');

    expect(await screen.findByText(`${copy.rolesLabel}: owner, content_editor`)).toBeTruthy();
    expect(screen.getByRole('heading', { name: copy.dashboardTitle })).toBeTruthy();

    // Home says what each screen is for.
    for (const screenDef of SCREENS) {
      expect(screen.getByText(screenDef.about)).toBeTruthy();
    }

    for (const screenDef of SCREENS) {
      fireEvent.click(screen.getByRole('link', { name: new RegExp(`^${screenDef.title} `) }));
      expect(await screen.findByRole('heading', { name: screenDef.title })).toBeTruthy();
      // Every screen but `/learners` fetches on arrival, and this stub has no rows for
      // them, so each shows the generic failure. `/learners` waits for a search, so it shows the form.
      if (screenDef.to === '/learners') {
        expect(screen.getByRole('button', { name: copy.learnersSearch })).toBeTruthy();
      } else {
        expect(await screen.findByText(copy.unexpected)).toBeTruthy();
      }
      expect(screen.queryByText(builtBy(screenDef.task))).toBeNull();
      await router.navigate({ to: '/' });
      expect(await screen.findByRole('heading', { name: copy.dashboardTitle })).toBeTruthy();
    }
  });

  it('links every screen from the top nav on every signed-in page, marking the current one', async () => {
    stubMe(meResponse());
    renderAdmin('/learners');

    const nav = await screen.findByRole('navigation', { name: copy.navLabel });
    const home = within(nav).getByRole('link', { name: copy.navHome });
    expect(home.getAttribute('aria-current')).toBeNull();
    expect(
      within(nav).getByRole('link', { name: copy.learnersTitle }).getAttribute('aria-current'),
    ).toBe('page');

    // Straight from one screen to another, without going home.
    fireEvent.click(within(nav).getByRole('link', { name: copy.auditTitle }));
    expect(await screen.findByRole('heading', { name: copy.auditTitle })).toBeTruthy();
    expect(
      within(nav).getByRole('link', { name: copy.auditTitle }).getAttribute('aria-current'),
    ).toBe('page');
    expect(
      within(nav).getByRole('link', { name: copy.learnersTitle }).getAttribute('aria-current'),
    ).toBeNull();

    fireEvent.click(home);
    expect(await screen.findByRole('heading', { name: copy.dashboardTitle })).toBeTruthy();
    expect(home.getAttribute('aria-current')).toBe('page');
  });

  it('shows the not-found copy for an unknown path', async () => {
    stubMe(meResponse());
    const { router } = renderAdmin('/missing');
    expect(await screen.findByRole('heading', { name: copy.notFound })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/missing');
  });
});
