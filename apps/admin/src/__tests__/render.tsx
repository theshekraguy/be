import { render, type RenderResult } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { createQueryClient, createTestRouter } from '../router';
import { AdminTheme } from '../screens';

export function renderAdmin(path: string): RenderResult & {
  readonly router: ReturnType<typeof createTestRouter>;
  readonly queryClient: ReturnType<typeof createQueryClient>;
} {
  const queryClient = createQueryClient();
  const router = createTestRouter(path);
  const view = render(
    <QueryClientProvider client={queryClient}>
      <AdminTheme>
        <RouterProvider router={router} />
      </AdminTheme>
    </QueryClientProvider>,
  );
  return { ...view, router, queryClient };
}

export function problemResponse(
  status: number,
  code: string,
  fields?: readonly { readonly path: string; readonly code: string }[],
): Response {
  return new Response(
    JSON.stringify({
      type: 'https://boroeilish.com/problems/test',
      title: code,
      status,
      code,
      ...(fields === undefined ? {} : { fields }),
      traceId: 'trace-test',
    }),
    { status, headers: { 'content-type': 'application/problem+json' } },
  );
}

export const ADMIN_USER_ID = '01900000-0000-7000-8000-000000000001';

export function meResponse(roles: readonly string[] = ['owner']): Response {
  return new Response(JSON.stringify({ userId: ADMIN_USER_ID, roles }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

export function emptyResponse(status: number): Response {
  return new Response(null, { status });
}

/** The URL `fetch` was called with. The app always passes a string path. */
export function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}
