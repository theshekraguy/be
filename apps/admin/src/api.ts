import { Problem, type ProblemField } from '@boro/schemas';

/**
 * CSRF header the API requires on every admin call (`05 §16` AQ16). A cross-site
 * form cannot set a custom header. The value is the one `assertCsrfHeader` checks.
 */
const ADMIN_CSRF_HEADER = 'x-boro-admin';

/**
 * A failed admin call. `status` is the HTTP status; `code` is the problem+json
 * machine code when the body is one, otherwise `INTERNAL`; `fields` its field-level
 * codes, if any. Server `detail` is never copied onto this error — it is developer
 * prose (`05 §4.3`).
 */
export class AdminApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: readonly ProblemField[];

  constructor(status: number, code: string, fields: readonly ProblemField[] = []) {
    super(code);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

interface ParseSchema<T> {
  parse: (data: unknown) => T;
}

type AdminFetchInit = Omit<RequestInit, 'credentials'>;

/**
 * One client for the admin API.
 *
 * The session cookie is httpOnly (`__Host-boro_admin`). This function never reads
 * or writes it — the browser attaches it because of `credentials: 'include'`.
 * `schema`, when present, Zod-parses a successful body (`packages/schemas`).
 */
export async function adminFetch<T>(
  path: string,
  init: AdminFetchInit & { readonly schema: ParseSchema<T> },
): Promise<T>;
export async function adminFetch(path: string, init?: AdminFetchInit): Promise<void>;
export async function adminFetch(
  path: string,
  init?: AdminFetchInit & { readonly schema?: ParseSchema<unknown> },
): Promise<unknown> {
  const { schema, ...request } = init ?? {};

  const headers = new Headers(request.headers);
  // Set after the caller's headers so a caller cannot drop the CSRF token.
  headers.set(ADMIN_CSRF_HEADER, '1');
  if (typeof request.body === 'string' && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }

  const res = await fetch(path, {
    ...request,
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    const problem = Problem.safeParse(await readJson(res));
    if (!problem.success) throw new AdminApiError(res.status, 'INTERNAL');
    throw new AdminApiError(res.status, problem.data.code, problem.data.fields ?? []);
  }

  if (schema === undefined) return undefined;
  return schema.parse(await readJson(res));
}

/** Empty and non-JSON bodies become null so the caller can branch on the status. */
async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (text.length === 0) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
