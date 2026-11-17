import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReviewQueueQuery, type ReviewQueueResponse } from '@boro/schemas';
import type { z } from 'zod';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { ReviewService } from './review.service.js';
import { REVIEW_SERVICE } from './review.tokens.js';

type ReviewQueueParams = z.infer<typeof ReviewQueueQuery>;

/**
 * `05 §4.4` `GET /v1/review/queue`. Read-only: nothing is written, so there is no
 * `Idempotency-Key`. Grading is a different endpoint.
 */
@ApiTags('review')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'review', version: '1' })
export class ReviewController {
  constructor(@Inject(REVIEW_SERVICE) private readonly review: ReviewService) {}

  @Get('queue')
  @ApiOperation({ summary: "The learner's due SRS cards, capped, each with one exercise" })
  async queue(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Query(new ZodValidationPipe(ReviewQueueQuery)) query: ReviewQueueParams,
  ): Promise<ReviewQueueResponse> {
    return this.review.queue(learner.userId, query.limit);
  }
}
