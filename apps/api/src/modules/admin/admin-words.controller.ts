import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Ip,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import {
  AdminWordQueueQuery,
  ApproveAdminWordRequest,
  RejectAdminWordRequest,
  UpdateAdminWordRequest,
  Uuid,
  type AdminWordDetail,
  type AdminWordQueueResponse,
  type AdminWordReviewResponse,
} from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AdminGuard, AdminRoles, CurrentAdmin } from './admin.guard.js';
import type { AdminService, AuthenticatedAdmin } from './admin.service.js';
import { ADMIN_SERVICE } from './admin.tokens.js';

/**
 * The word editor (`20 §5.3` screen 1, T-071, AQ33). Every admin role may READ a word,
 * as with the content list (AQ23): content is not sensitive. The guard admits the
 * content roles to the changes; WHICH change each role may make is the engine's
 * (`canEditContent`, `canTransition`), checked in the service — so an editor can fix a
 * draft but only a reviewer, admin or owner approves (I6). Every change writes one
 * audit row in its own transaction. No `Idempotency-Key`: nothing is awarded, and a
 * repeat carries a stale `expectedUpdatedAt`, so it is a 409, not a second change.
 */
@ApiExcludeController()
@Controller({ path: 'admin/words', version: '1' })
@UseGuards(AdminGuard)
export class AdminWordsController {
  constructor(@Inject(ADMIN_SERVICE) private readonly admins: AdminService) {}

  @Get()
  @AdminRoles('admin', 'content_editor', 'content_reviewer', 'support', 'analyst', 'readonly')
  async queue(
    @Query(new ZodValidationPipe(AdminWordQueueQuery)) query: AdminWordQueueQuery,
  ): Promise<AdminWordQueueResponse> {
    return this.admins.wordQueue(query);
  }

  @Get(':id')
  @AdminRoles('admin', 'content_editor', 'content_reviewer', 'support', 'analyst', 'readonly')
  async detail(@Param('id', new ZodValidationPipe(Uuid)) id: string): Promise<AdminWordDetail> {
    return this.admins.word(id);
  }

  @Patch(':id')
  @AdminRoles('content_editor', 'content_reviewer', 'admin')
  async update(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(UpdateAdminWordRequest)) body: UpdateAdminWordRequest,
    @Ip() ip: string,
    @Headers('user-agent') ua: string | undefined,
  ): Promise<AdminWordDetail> {
    return this.admins.updateWord(admin, id, body, { ip, userAgent: ua ?? null });
  }

  @Post(':id/approve')
  @HttpCode(200)
  @AdminRoles('content_editor', 'content_reviewer', 'admin')
  async approve(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(ApproveAdminWordRequest)) body: ApproveAdminWordRequest,
    @Ip() ip: string,
    @Headers('user-agent') ua: string | undefined,
  ): Promise<AdminWordReviewResponse> {
    return this.admins.reviewWord(admin, id, 'approve', body, { ip, userAgent: ua ?? null });
  }

  @Post(':id/reject')
  @HttpCode(200)
  @AdminRoles('content_editor', 'content_reviewer', 'admin')
  async reject(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(RejectAdminWordRequest)) body: RejectAdminWordRequest,
    @Ip() ip: string,
    @Headers('user-agent') ua: string | undefined,
  ): Promise<AdminWordReviewResponse> {
    return this.admins.reviewWord(admin, id, 'reject', body, { ip, userAgent: ua ?? null });
  }
}
