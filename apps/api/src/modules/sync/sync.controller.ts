import { Body, Controller, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SyncBatchRequest, type SyncBatchResponse } from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { SyncService } from './sync.service.js';
import { SYNC_SERVICE } from './sync.tokens.js';

/**
 * `05 §8.2`: the device's outbox, replayed in one request (`05 §16` AQ31). Not
 * `@Idempotent()` itself: every entry carries its own key, and each is replayed under
 * the scope its online endpoint uses.
 */
@ApiTags('sync')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'sync', version: '1' })
export class SyncController {
  constructor(@Inject(SYNC_SERVICE) private readonly sync: SyncService) {}

  @Post('batch')
  @HttpCode(200)
  @ApiOperation({ summary: 'Replay queued offline mutations in the order they happened' })
  async batch(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Body(new ZodValidationPipe(SyncBatchRequest)) body: SyncBatchRequest,
  ): Promise<SyncBatchResponse> {
    return this.sync.batch(learner, body.entries);
  }
}
