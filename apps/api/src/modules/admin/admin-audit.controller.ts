import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { AuditQuery, type AuditListResponse } from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AdminGuard, AdminRoles } from './admin.guard.js';
import type { AdminService } from './admin.service.js';
import { ADMIN_SERVICE } from './admin.tokens.js';

/**
 * The audit log viewer's read (`20 §5.3` screen 5, T-074, AQ21). `admin` only (and
 * `owner`, who passes every check): the log holds IPs and before/after rows, so support
 * and analysts do not read it. Not in the public API docs.
 */
@ApiExcludeController()
@Controller({ path: 'admin/audit', version: '1' })
@UseGuards(AdminGuard)
export class AdminAuditController {
  constructor(@Inject(ADMIN_SERVICE) private readonly admins: AdminService) {}

  @Get()
  @AdminRoles('admin')
  async list(
    @Query(new ZodValidationPipe(AuditQuery)) query: AuditQuery,
  ): Promise<AuditListResponse> {
    // The guard has already checked the session, the CSRF header and the role.
    return this.admins.audit(query);
  }
}
