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
    const header = req.headers['authorization'];
    const value = Array.isArray(header) ? header[0] : header;
    if (typeof value !== 'string' || !/^Bearer\s+\S+$/i.test(value)) {
      throw new UnauthenticatedError('UNAUTHENTICATED');
    }
    req.learner = await this.auth.authenticate(value.replace(/^Bearer\s+/i, ''));
    return true;
  }
}

/** The authenticated learner. Only valid on a route behind `AuthGuard`. */
export const CurrentLearner = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedLearner => {
    const learner = ctx.switchToHttp().getRequest<RequestWithLearner>().learner;
    // Reaching here without one means a route forgot `@UseGuards(AuthGuard)`.
    if (learner === undefined) throw new UnauthenticatedError('UNAUTHENTICATED');
    return learner;
  },
);
