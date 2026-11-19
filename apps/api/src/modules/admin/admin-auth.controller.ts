import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Ip,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { AdminLoginRequest, AdminMeResponse } from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { adminCookieHeader } from './admin-session.js';
import { AdminGuard, AdminRoles, CurrentAdmin, assertCsrfHeader } from './admin.guard.js';
import type { AdminService, AuthenticatedAdmin } from './admin.service.js';
import { ADMIN_SERVICE } from './admin.tokens.js';

const ALL_ROLES = [
  'admin',
  'content_editor',
  'content_reviewer',
  'support',
  'analyst',
  'readonly',
] as const;

/**
 * Admin sign-in — `20 §5.3`, AQ16. Kept out of the public OpenAPI document: the admin
 * surface is not part of the learner API contract.
 */
@ApiExcludeController()
@Controller({ path: 'admin/auth', version: '1' })
export class AdminAuthController {
  constructor(@Inject(ADMIN_SERVICE) private readonly admins: AdminService) {}

  @Post('login')
  @HttpCode(204)
  async login(
    @Body(new ZodValidationPipe(AdminLoginRequest)) body: AdminLoginRequest,
    @Ip() ip: string,
    @Headers() headers: Record<string, unknown>,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    assertCsrfHeader(headers);
    const ua = headers['user-agent'];
    const cookie = await this.admins.login(body.email, body.password, {
      ip,
      userAgent: typeof ua === 'string' ? ua : null,
    });
    void reply.header('set-cookie', adminCookieHeader(cookie, this.admins.ttlSeconds));
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(AdminGuard)
  @AdminRoles(...ALL_ROLES)
  async logout(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Ip() ip: string,
    @Headers('user-agent') ua: string | undefined,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.admins.logout(admin, { ip, userAgent: ua ?? null });
    void reply.header('set-cookie', adminCookieHeader('', 0));
  }

  @Get('me')
  @UseGuards(AdminGuard)
  @AdminRoles(...ALL_ROLES)
  me(@CurrentAdmin() admin: AuthenticatedAdmin): AdminMeResponse {
    return AdminMeResponse.parse({ userId: admin.userId, roles: admin.roles });
  }
}
