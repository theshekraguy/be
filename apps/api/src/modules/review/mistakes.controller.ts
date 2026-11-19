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
  CursorQuery,
  SubmitAnswerRequest,
  Uuid,
  type MistakeAnswerResponse,
  type MistakeListResponse,
  type MistakeRetryResponse,
} from '@boro/schemas';
import { Idempotent } from '../../common/decorators/idempotent.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { MistakesService } from './mistakes.service.js';
import { MISTAKES_SERVICE } from './review.tokens.js';

/**
 * `GET /v1/review/mistakes`, `GET /v1/review/mistakes/retry`, and
 * `POST /v1/review/mistakes/{exerciseId}/answer`. The answer requires
 * `Idempotency-Key` and replays like a grade (`05 §4.3`), even though a retry
 * awards nothing in v0.1 — the review row must not be written twice (I3).
 */
@ApiTags('review')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'review/mistakes', version: '1' })
export class MistakesController {
  constructor(@Inject(MISTAKES_SERVICE) private readonly mistakes: MistakesService) {}

  @Get()
  @ApiOperation({ summary: "The learner's open mistakes, newest first" })
  async list(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Query(new ZodValidationPipe(CursorQuery)) query: CursorQuery,
  ): Promise<MistakeListResponse> {
    return this.mistakes.list(learner.userId, query);
  }

  @Get('retry')
  @ApiOperation({ summary: 'Up to 10 open mistakes as a retry queue, oldest first' })
  async retry(@CurrentLearner() learner: AuthenticatedLearner): Promise<MistakeRetryResponse> {
    return this.mistakes.retry(learner.userId);
  }

  @Post(':exerciseId/answer')
  @HttpCode(200)
  @Idempotent()
  @ApiOperation({ summary: 'Grade a retry of one open mistake. Awards nothing in v0.1' })
  async answer(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Headers('idempotency-key') key: string,
    @Param('exerciseId', new ZodValidationPipe(Uuid)) exerciseId: string,
    @Body(new ZodValidationPipe(SubmitAnswerRequest)) body: SubmitAnswerRequest,
  ): Promise<MistakeAnswerResponse> {
    return this.mistakes.answer(learner.userId, exerciseId, body, key);
  }
}
