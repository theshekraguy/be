import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  GradeCardRequest,
  ReviewQueueQuery,
  Uuid,
  type GradeCardResponse,
  type ReviewQueueResponse,
} from '@boro/schemas';
import { Idempotent } from '../../common/decorators/idempotent.decorator.js';
import type { GradeService } from './grade.service.js';
import type { z } from 'zod';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { ReviewService } from './review.service.js';
import { GRADE_SERVICE, REVIEW_SERVICE } from './review.tokens.js';

type ReviewQueueParams = z.infer<typeof ReviewQueueQuery>;

/**
 * `05 §4.4` `GET /v1/review/queue` (read-only, no `Idempotency-Key`),
 * `POST /v1/review/cards/{id}/grade` and `POST /v1/review/senses/{senseId}/grade` (P114).
 */
@ApiTags('review')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'review', version: '1' })
export class ReviewController {
  constructor(
    @Inject(REVIEW_SERVICE) private readonly review: ReviewService,
    @Inject(GRADE_SERVICE) private readonly grader: GradeService,
  ) {}

  @Get('queue')
  @ApiOperation({ summary: "The learner's due SRS cards, capped, each with one exercise" })
  async queue(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Query(new ZodValidationPipe(ReviewQueueQuery)) query: ReviewQueueParams,
  ): Promise<ReviewQueueResponse> {
    return this.review.queue(learner.userId, query.limit);
  }

  /**
   * `05 §4.4` AQ13: the learner's answer, graded on the server. `Idempotency-Key` is
   * required — it awards XP and GP and an offline outbox replays it (`05 §4.3`).
   */
  @Post('cards/:cardId/grade')
  @HttpCode(200)
  @Idempotent()
  @ApiOperation({ summary: 'Grade an answer to a due card and receive what it earned' })
  async grade(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Headers('idempotency-key') key: string,
    @Param('cardId') cardId: string,
    @Body(new ZodValidationPipe(GradeCardRequest)) body: GradeCardRequest,
  ): Promise<GradeCardResponse> {
    return this.grader.grade(learner.userId, cardId, body, key);
  }

  /**
   * P114: the first answer to a word sense the learner has no card for — the
   * Vocabulary Lab deck's new words. Creates the `recognition` card (I3) within
   * today's new-card allowance and grades it like a review; same response, same
   * `Idempotency-Key` rule. `senseId` is checked by the service against the item.
   */
  @Post('senses/:senseId/grade')
  @HttpCode(200)
  @Idempotent()
  @ApiOperation({ summary: 'Grade a first answer to a word sense, creating its card' })
  async gradeNew(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Headers('idempotency-key') key: string,
    @Param('senseId', new ZodValidationPipe(Uuid)) senseId: string,
    @Body(new ZodValidationPipe(GradeCardRequest)) body: GradeCardRequest,
  ): Promise<GradeCardResponse> {
    return this.grader.gradeNew(learner.userId, senseId, body, key);
  }
}
