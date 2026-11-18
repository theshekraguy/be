import type { ProblemCode } from '@boro/schemas';

/**
 * A failed API call, as the app sees it: a machine `code` the client localises (I1),
 * never server prose. `NETWORK` and `TIMEOUT` are the client's own codes for "the
 * request never got an answer", which is normal on Dhaka 3G, not exceptional.
 *
 * Its own module, free of Expo imports, so the session logic that branches on it
 * can be tested in Node.
 */
export class ApiError extends Error {
  constructor(
    readonly code: ProblemCode | 'NETWORK' | 'TIMEOUT',
    readonly status: number,
  ) {
    super(code);
    this.name = 'ApiError';
  }
}

/** The server answered, and said this credential is dead — not "you are offline". */
export function isAuthRejection(err: unknown): boolean {
  return err instanceof ApiError && err.status === HTTP_UNAUTHORIZED;
}

const HTTP_UNAUTHORIZED = 401;
