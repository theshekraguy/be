import {
  Inject,
  Injectable,
  SetMetadata,
  createParamDecorator,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AdminRole } from '@boro/db';
import { ForbiddenError } from '../../common/errors/app-error.js';
import { ADMIN_CSRF_HEADER, readAdminCookie } from './admin-session.js';
import type { AdminService, AuthenticatedAdmin } from './admin.service.js';
import { ADMIN_SERVICE } from './admin.tokens.js';

interface AdminRequest {
  headers: Record<string, unknown>;
  admin?: AuthenticatedAdmin;
}

const ROLES_KEY = 'boro:admin-roles';

/**
 * `20 §5.3`: an RBAC check on EVERY admin endpoint. A controller or route without
 * `@AdminRoles(...)` is refused — forgetting the decorator fails closed, not open.
 * `owner` passes every check.
 */
export const AdminRoles = (...roles: AdminRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);

/** Cross-site requests cannot set a custom header; every admin request must (CSRF). */
export function assertCsrfHeader(headers: Record<string, unknown>): void {
  if (headers[ADMIN_CSRF_HEADER] !== '1') throw new ForbiddenError('FORBIDDEN');
}

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    @Inject(ADMIN_SERVICE) private readonly admins: AdminService,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AdminRequest>();
    const cookie = req.headers['cookie'];
    // Authenticate first: with the surface off this is a 404, and an anonymous
    // caller learns nothing about roles or CSRF.
    const admin = await this.admins.authenticate(
      readAdminCookie(typeof cookie === 'string' ? cookie : undefined),
    );
    assertCsrfHeader(req.headers);
    const required = this.reflector.getAllAndOverride<AdminRole[] | undefined>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (required === undefined || required.length === 0) throw new ForbiddenError('FORBIDDEN');
    if (!admin.roles.includes('owner') && !required.some((r) => admin.roles.includes(r))) {
      throw new ForbiddenError('FORBIDDEN');
    }
    req.admin = admin;
    return true;
  }
}

export const CurrentAdmin = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthenticatedAdmin => {
    const admin = ctx.switchToHttp().getRequest<AdminRequest>().admin;
    if (admin === undefined) throw new Error('CurrentAdmin used without AdminGuard');
    return admin;
  },
);
