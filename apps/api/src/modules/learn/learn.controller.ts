import { Body, Controller, Headers, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateSessionRequest,
  SubmitAnswerRequest,
  type CreateSessionResponse,
  type SubmitAnswerResponse,
} from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { Idempotent } from '../../common/decorators/idempotent.decorator.js';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { LearnService } from './learn.service.js';
import { LEARN_SERVICE } from './learn.tokens.js';

/**
 * `05 §4.4`. T-008 implements create and answer; `complete` lands with T-026, since
 * it awards XP, GP and a streak day and those need the full engine path.
 */
@ApiTags('learn')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'learn/lesson-sessions', version: '1' })
export class LearnController {
  constructor(@Inject(LEARN_SERVICE) private readonly learn: LearnService) {}

  @Post()
  @ApiOperation({ summary: 'Start a lesson session and get its item queue' })
  async create(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Body(new ZodValidationPipe(CreateSessionRequest)) body: CreateSessionRequest,
  ): Promise<CreateSessionResponse> {
    // Account age decides the hearts grace (`02 §5.4`). Hearts are not persisted
    // until T-026, and `answers` always reports them off, so every learner is
    // treated as new here too: the two responses agree, and it never costs a heart.
    return this.learn.createSession(learner.userId, 0, body);
  }

  /**
   * `Idempotency-Key` is required: an offline replay that submits the same answer
   * twice must not append two reviews and schedule the card twice (`05 §4.3`).
   */
  @Post(':sessionId/answers')
  @Idempotent()
  @ApiOperation({ summary: 'Submit one answer' })
  async answer(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Headers('idempotency-key') key: string | undefined,
    @Param('sessionId') sessionId: string,
    @Body(new ZodValidationPipe(SubmitAnswerRequest)) body: SubmitAnswerRequest,
  ): Promise<SubmitAnswerResponse> {
    return this.learn.submitAnswer(learner.userId, sessionId, body, key ?? null);
  }
}
