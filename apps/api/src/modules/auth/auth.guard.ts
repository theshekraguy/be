import {
  Inject,
  Injectable,
  createParamDecorator,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { UnauthenticatedError } from '../../common/errors/app-error.js';
import type { AuthService, AuthenticatedLearner } from './auth.service.js';
import { AUTH_SERVICE } from './auth.tokens.js';

interface RequestWithLearner {
  headers: Record<string, unknown>;
  learner?: AuthenticatedLearner;
}

/**
 * Requires `Authorization: Bearer <access token>` (`05 §7.2`) and attaches the
 * learner to the request. Every failure is a 401 with a machine code — the client
 * refreshes on `TOKEN_EXPIRED` and signs in again on anything else.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(AUTH_SERVICE) private readonly auth: AuthService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<RequestWithLearner>();
    const token = bearerToken(req);
    if (token === null) throw new UnauthenticatedError('UNAUTHENTICATED');
    req.learner = await this.auth.authenticate(token);
    return true;
  }
}

/**
 * For routes that work signed out but act differently signed in — `register` and
 * `google`, which upgrade a guest in place when a guest calls them (DBQ6).
 *
 * No header: the request proceeds anonymously. A header that is present but bad is
 * still a 401, never silently ignored — otherwise a guest whose token had expired
 * would sign up into a NEW account and strand its own progress.
 */
@Injectable()
export class OptionalAuthGuard implements CanActivate {
  constructor(@Inject(AUTH_SERVICE) private readonly auth: AuthService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<RequestWithLearner>();
    if (req.headers['authorization'] === undefined) return true;
    const token = bearerToken(req);
    if (token === null) throw new UnauthenticatedError('UNAUTHENTICATED');
    req.learner = await this.auth.authenticate(token);
    return true;
  }
}

function bearerToken(req: RequestWithLearner): string | null {
  const header = req.headers['authorization'];
  const value = Array.isArray(header) ? header[0] : header;
  if (typeof value !== 'string' || !/^Bearer\s+\S+$/i.test(value)) return null;
  return value.replace(/^Bearer\s+/i, '');
}

/** The learner behind `OptionalAuthGuard`, or null for an anonymous request. */
export const OptionalLearner = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedLearner | null =>
    ctx.switchToHttp().getRequest<RequestWithLearner>().learner ?? null,
);

/** The authenticated learner. Only valid on a route behind `AuthGuard`. */
export const CurrentLearner = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedLearner => {
    const learner = ctx.switchToHttp().getRequest<RequestWithLearner>().learner;
    // Reaching here without one means a route forgot `@UseGuards(AuthGuard)`.
    if (learner === undefined) throw new UnauthenticatedError('UNAUTHENTICATED');
    return learner;
  },
);
