import {
  Catch,
  HttpException,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { PROBLEM_STATUS, type Problem, type ProblemCode } from '@boro/schemas';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { AppError } from '../errors/app-error.js';

/**
 * Turns every thrown error into RFC 9457 `application/problem+json` — `05 §4.3`.
 *
 * One filter for the whole app, so there is exactly one place that decides what a
 * client sees. Three rules it enforces:
 *
 *   1. Every response carries a stable machine `code` from the closed enum in
 *      `@boro/schemas`. The client localises it (I1).
 *   2. An unrecognised error becomes `INTERNAL` with no detail. A stack trace or an
 *      ORM message leaking to a client is an information disclosure, and it is also
 *      prose the client cannot localise.
 *   3. Every response carries a `traceId` matching the log line, so a learner's
 *      screenshot is enough to find the request.
 */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  constructor(private readonly problemBaseUrl: string) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const reply = http.getResponse<FastifyReply>();
    const request = http.getRequest<FastifyRequest>();
    const traceId = request.id;

    const problem = this.toProblem(exception, traceId, request.url);

    // 5xx is our fault and gets the stack; 4xx is the client's and does not.
    if (problem.status >= 500) {
      this.logger.error({ err: exception, traceId, code: problem.code }, problem.title);
    } else {
      this.logger.warn({ traceId, code: problem.code, status: problem.status }, problem.title);
    }

    void reply
      .status(problem.status)
      .header('content-type', 'application/problem+json; charset=utf-8')
      .send(problem);
  }

  private toProblem(exception: unknown, traceId: string, instance: string): Problem {
    if (exception instanceof AppError) {
      return this.build(exception.code, traceId, instance, {
        detail: exception.message,
        ...(exception.fields !== undefined ? { fields: [...exception.fields] } : {}),
        ...(exception.retryAfterSeconds !== undefined
          ? { retryAfterSeconds: exception.retryAfterSeconds }
          : {}),
      });
    }

    // A Zod error that escaped the validation pipe still has to come back as a
    // problem, with the field paths the client needs to highlight.
    if (exception instanceof ZodError) {
      return this.build('VALIDATION_FAILED', traceId, instance, {
        detail: 'Request failed schema validation',
        fields: exception.issues.map((i) => ({ path: i.path.join('.'), code: i.code })),
      });
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code = mapHttpStatus(status);
      // `detail` only for 4xx. A 5xx message describes OUR failure — an upstream
      // host, a driver error — and passing it through is an information disclosure.
      // A test caught a 502's "upstream" message reaching the client this way.
      return this.build(code, traceId, instance, status < 500 ? { detail: exception.message } : {});
    }

    // Deliberately opaque. The cause is in the log, keyed by traceId.
    return this.build('INTERNAL', traceId, instance, {});
  }

  private build(
    code: ProblemCode,
    traceId: string,
    instance: string,
    extra: { detail?: string; fields?: Problem['fields']; retryAfterSeconds?: number },
  ): Problem {
    return {
      type: `${this.problemBaseUrl}/${slug(code)}`,
      title: titleFor(code),
      status: PROBLEM_STATUS[code],
      code,
      traceId,
      instance,
      ...extra,
    };
  }
}

/** `NOT_FOUND` -> `not-found`, for the `type` URI. */
function slug(code: ProblemCode): string {
  return code.toLowerCase().replace(/_/g, '-');
}

/** English, developer-facing. Never shown to a learner (I1). */
function titleFor(code: ProblemCode): string {
  return code
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^./, (c) => c.toUpperCase());
}

/** Nest throws plain HttpExceptions from its own guards and pipes. */
function mapHttpStatus(status: number): ProblemCode {
  switch (status) {
    case 400:
      return 'VALIDATION_FAILED';
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 422:
      return 'VALIDATION_FAILED';
    case 429:
      return 'RATE_LIMITED';
    case 503:
      return 'SERVICE_UNAVAILABLE';
    default:
      return status >= 500 ? 'INTERNAL' : 'VALIDATION_FAILED';
  }
}
