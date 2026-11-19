import {
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  Ip,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import {
  AdminContentKind,
  AdminContentListQuery,
  SetContentStatusRequest,
  type AdminContentListResponse,
  Uuid,
  type SetContentStatusResponse,
} from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AdminGuard, AdminRoles, CurrentAdmin } from './admin.guard.js';
import type { AdminService, AuthenticatedAdmin } from './admin.service.js';
import { ADMIN_SERVICE } from './admin.tokens.js';

/**
 * Content status toggles (`20 §5.3` screen 4, T-074, AQ22). The guard admits the
 * content roles; WHICH move each role may make is the engine's `canTransition`, checked
 * in the service. No `Idempotency-Key`: nothing is awarded, and a repeat with the same
 * `from` is refused as stale (409) rather than applied twice. Every change is audited.
 */
@ApiExcludeController()
@Controller({ path: 'admin/content', version: '1' })
@UseGuards(AdminGuard)
export class AdminContentController {
  constructor(@Inject(ADMIN_SERVICE) private readonly admins: AdminService) {}

  /** AQ23: every admin role may read the list; content is not sensitive. */
  @Get()
  @AdminRoles('admin', 'content_editor', 'content_reviewer', 'support', 'analyst', 'readonly')
  async list(
    @Query(new ZodValidationPipe(AdminContentListQuery)) query: AdminContentListQuery,
  ): Promise<AdminContentListResponse> {
    return this.admins.listContent(query);
  }

  @Patch(':kind/:id/status')
  @AdminRoles('content_editor', 'content_reviewer', 'admin')
  async setStatus(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('kind', new ZodValidationPipe(AdminContentKind)) kind: AdminContentKind,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(SetContentStatusRequest)) body: SetContentStatusRequest,
    @Ip() ip: string,
    @Headers('user-agent') ua: string | undefined,
  ): Promise<SetContentStatusResponse> {
    return this.admins.setContentStatus(admin, kind, id, body, { ip, userAgent: ua ?? null });
  }
}
