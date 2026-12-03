import { QueryClient } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
} from '@tanstack/react-router';
import { AuditPage } from './AuditPage';
import { ContentPage } from './ContentPage';
import { LearnerDetailPage, LearnersPage } from './LearnersPage';
import { QualityPage } from './QualityPage';
import { WordsPage } from './WordsPage';
import {
  DashboardPage,
  LoginPage,
  NotFoundPage,
  PlaceholderPage,
  RootShell,
  SCREENS,
  SignedInLayout,
} from './screens';

const rootRoute = createRootRoute({
  component: RootShell,
  notFoundComponent: NotFoundPage,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: LoginPage,
});

/** Pathless layout: every screen under it requires a signed-in admin. */
const signedInRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'signed-in',
  component: SignedInLayout,
});

const dashboardRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: '/',
  component: DashboardPage,
});

// No search params. The query can be an email, so it stays in memory (`learners.ts`).
const learnersRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: '/learners',
  component: LearnersPage,
});

const learnerDetailRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: '/learners/$id',
  component: LearnerDetailPage,
});

const screenRoutes = SCREENS.filter((screen) => screen.to !== '/learners').map((screen) => {
  // Every screen is built; `/learners` has its own routes above. The placeholder stays
  // for a screen added to `SCREENS` before its page exists.
  const Placeholder = function ScreenPlaceholder() {
    return <PlaceholderPage title={screen.title} task={screen.task} />;
  };
  const component =
    screen.to === '/quality'
      ? QualityPage
      : screen.to === '/audit'
        ? AuditPage
        : screen.to === '/content'
          ? ContentPage
          : screen.to === '/words'
            ? WordsPage
            : Placeholder;
  return createRoute({
    getParentRoute: () => signedInRoute,
    path: screen.to,
    component,
  });
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  signedInRoute.addChildren([dashboardRoute, learnersRoute, learnerDetailRoute, ...screenRoutes]),
]);

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

export function createAdminRouter(history?: RouterHistory) {
  return createRouter({
    routeTree,
    ...(history !== undefined ? { history } : {}),
  });
}

/** A router whose first location is `path`, for tests. The app uses the browser. */
export function createTestRouter(path: string) {
  return createAdminRouter(createMemoryHistory({ initialEntries: [path] }));
}

export type AdminRouter = ReturnType<typeof createAdminRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AdminRouter;
  }
}
