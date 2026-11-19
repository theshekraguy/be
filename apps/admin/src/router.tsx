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

const screenRoutes = SCREENS.map((screen) => {
  // `/audit` and `/content` are built. The rest stay placeholders.
  const Placeholder = function ScreenPlaceholder() {
    return <PlaceholderPage title={screen.title} task={screen.task} />;
  };
  const component =
    screen.to === '/audit' ? AuditPage : screen.to === '/content' ? ContentPage : Placeholder;
  return createRoute({
    getParentRoute: () => signedInRoute,
    path: screen.to,
    component,
  });
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  signedInRoute.addChildren([dashboardRoute, ...screenRoutes]),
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
