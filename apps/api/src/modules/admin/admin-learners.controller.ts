import { Controller, Get, Headers, Inject, Ip, Param, Query, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import {
  LearnerSearchQuery,
  Uuid,
  type LearnerDetail,
  type LearnerSearchResponse,
} from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AdminGuard, AdminRoles, CurrentAdmin } from './admin.guard.js';
import type { AdminService, AuthenticatedAdmin } from './admin.service.js';
import { ADMIN_SERVICE } from './admin.tokens.js';

/**
 * Learner support, read-only (`20 §5.3` screen 3, T-073, AQ25). `support` and `admin`
 * only — this is personal data. Every search and every view writes an audit row.
 */
@ApiExcludeController()
@Controller({ path: 'admin/learners', version: '1' })
@UseGuards(AdminGuard)
export class AdminLearnersController {
  constructor(@Inject(ADMIN_SERVICE) private readonly admins: AdminService) {}

  @Get()
  @AdminRoles('support', 'admin')
  async search(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Query(new ZodValidationPipe(LearnerSearchQuery)) query: LearnerSearchQuery,
    @Ip() ip: string,
    @Headers('user-agent') ua: string | undefined,
  ): Promise<LearnerSearchResponse> {
    return this.admins.searchLearners(admin, query.q, { ip, userAgent: ua ?? null });
  }

  @Get(':id')
  @AdminRoles('support', 'admin')
  async detail(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
    @Ip() ip: string,
    @Headers('user-agent') ua: string | undefined,
  ): Promise<LearnerDetail> {
    return this.admins.learnerDetail(admin, id, { ip, userAgent: ua ?? null });
  }
}
