import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { ContentQualityQuery, type ContentQualityListResponse } from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AdminGuard, AdminRoles } from './admin.guard.js';
import type { AdminService } from './admin.service.js';
import { ADMIN_SERVICE } from './admin.tokens.js';

/**
 * The content-quality dashboard's read (`20 §5.3` screen 2, `09 §5.2`, T-072a).
 * Support does not see it: this is an editor's tool, not a learner-support tool.
 * Read-only, so it is not audited. Not in the public API docs.
 */
@ApiExcludeController()
@Controller({ path: 'admin/quality', version: '1' })
@UseGuards(AdminGuard)
export class AdminQualityController {
  constructor(@Inject(ADMIN_SERVICE) private readonly admins: AdminService) {}

  @Get()
  @AdminRoles('admin', 'content_editor', 'content_reviewer', 'analyst', 'readonly')
  async list(
    @Query(new ZodValidationPipe(ContentQualityQuery)) query: ContentQualityQuery,
  ): Promise<ContentQualityListResponse> {
    return this.admins.listQuality(query);
  }
}
