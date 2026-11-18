import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import type { Observable } from 'rxjs';
import { from, of, switchMap, tap } from 'rxjs';
import { AppError } from '../errors/app-error.js';
import { IDEMPOTENT_METADATA, type IdempotencyStore } from './idempotency.types.js';

/** Structural, so `common/` does not import from a feature module. */
type RequestWithLearner = FastifyRequest & { learner?: { readonly userId: string } };

/**
 * Idempotency — `05 §4.3`, and CLAUDE.md §5: "Idempotency is not optional."
 *
 * Any endpoint that awards XP, GP, pearls, a streak day, an achievement or money
 * accepts `Idempotency-Key` and replays the stored response for 48 hours. Without it,
 * an offline outbox replay double-awards — and `11 §8.2` makes "XP idempotent under
 * replay" a required property test.
 *
 * Two details that are easy to get wrong and both matter:
 *
 *   - The request body is FINGERPRINTED and compared. A client reusing a key with a
 *     different body is a bug on their side, and silently returning the old response
 *     hides it; `IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY` surfaces it instead.
 *   - Only a SUCCESSFUL response is stored. Caching a 500 would make a transient
 *     failure permanent for 48 hours, which is worse than the original failure.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly store: IdempotencyStore) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const handler = context.getHandler();
    const required = Reflect.getMetadata(IDEMPOTENT_METADATA, handler) === true;
    if (!required) return next.handle();

    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const key = headerValue(request, 'idempotency-key');

    if (key === null || key.length < 8) {
      throw new AppError('IDEMPOTENCY_KEY_REQUIRED', {
        detail:
          'This endpoint awards a reward and requires an Idempotency-Key header of at least 8 characters',
      });
    }

    // Scope by learner as well as key: two learners must never collide, however their
    // clients generate keys — a collision would replay one learner's response to
    // another. `AuthGuard` sets `learner` (guards run before interceptors). And scope
    // by the CONCRETE path, not the route pattern: the same key and body sent to two
    // different sessions is two requests, not one retried.
    const userId = (request as RequestWithLearner).learner?.userId ?? 'anonymous';
    const scopedKey = `${userId}:${request.method}:${request.url}:${key}`;
    const fingerprint = fingerprintOf(request.body);

    return from(this.store.get(scopedKey)).pipe(
      switchMap((existing) => {
        if (existing !== null) {
          if (existing.fingerprint !== fingerprint) {
            throw new AppError('IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY', {
              detail: 'This Idempotency-Key was already used with a different request body',
              meta: { scopedKey },
            });
          }
          return of(existing.response);
        }

        return next.handle().pipe(
          tap((response: unknown) => {
            // Store only on success. A failure must stay retryable.
            void this.store.set(scopedKey, { fingerprint, response });
          }),
        );
      }),
    );
  }
}

function headerValue(request: FastifyRequest, name: string): string | null {
  const raw = request.headers[name];
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw) && raw[0] !== undefined) return raw[0].trim();
  return null;
}

/**
 * A stable fingerprint of the body. Keys are sorted so `{a,b}` and `{b,a}` hash the
 * same — JSON key order is not meaningful and a client is free to change it.
 */
export function fingerprintOf(body: unknown): string {
  return createHash('sha256').update(stableStringify(body)).digest('hex');
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}
