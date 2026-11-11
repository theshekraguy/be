import { PROBLEM_STATUS, type ProblemCode, type ProblemField } from '@boro/schemas';

/**
 * Typed errors — `05 §4.3`. Throw these, never a bare string (CLAUDE.md §5).
 *
 * The `code` is the whole contract. `I1` says the server never returns user-facing
 * prose: it returns a stable machine code and the client localises it into Bangla.
 * `title` and `detail` here are English, developer-facing, and for logs — a client
 * that renders them has broken I1.
 *
 * The HTTP status is NOT a constructor argument. It comes from `PROBLEM_STATUS` in
 * `@boro/schemas`, so a controller cannot invent a different status for a code that
 * already has one, and the status a client sees for a given code never drifts.
 */
export class AppError extends Error {
  readonly code: ProblemCode;
  readonly status: number;
  readonly fields?: readonly ProblemField[];
  readonly retryAfterSeconds?: number;
  /** Structured context for the log. Never serialised into the response. */
  readonly meta?: Readonly<Record<string, unknown>>;

  constructor(
    code: ProblemCode,
    options: {
      detail?: string;
      fields?: readonly ProblemField[];
      retryAfterSeconds?: number;
      meta?: Readonly<Record<string, unknown>>;
      cause?: unknown;
    } = {},
  ) {
    super(
      options.detail ?? code,
      options.cause !== undefined ? { cause: options.cause } : undefined,
    );
    this.name = new.target.name;
    this.code = code;
    this.status = PROBLEM_STATUS[code];
    if (options.fields !== undefined) this.fields = options.fields;
    if (options.retryAfterSeconds !== undefined) this.retryAfterSeconds = options.retryAfterSeconds;
    if (options.meta !== undefined) this.meta = options.meta;
  }
}

/** The subclasses exist so a `catch` can discriminate without string matching. */
export class NotFoundError extends AppError {}
export class ConflictError extends AppError {}
export class ForbiddenError extends AppError {}
export class UnauthenticatedError extends AppError {}
export class ValidationError extends AppError {
  constructor(fields: readonly ProblemField[], detail?: string) {
    super('VALIDATION_FAILED', { ...(detail !== undefined ? { detail } : {}), fields });
  }
}
export class RateLimitedError extends AppError {
  constructor(retryAfterSeconds: number) {
    super('RATE_LIMITED', { retryAfterSeconds });
  }
}
