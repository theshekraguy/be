import { Body, Controller, Headers, Inject, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateSessionRequest,
  SubmitAnswerRequest,
  type CreateSessionResponse,
  type SubmitAnswerResponse,
} from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { Idempotent } from '../../common/decorators/idempotent.decorator.js';
import { devLearnerId } from '../../common/auth/dev-learner.js';
import type { LearnService } from './learn.service.js';
import { LEARN_SERVICE } from './learn.tokens.js';

/**
 * `05 §4.4`. T-008 implements create and answer; `complete` lands with T-026, since
 * it awards XP, GP and a streak day and those need the full engine path.
 */
@ApiTags('learn')
@Controller({ path: 'learn/lesson-sessions', version: '1' })
export class LearnController {
  constructor(@Inject(LEARN_SERVICE) private readonly learn: LearnService) {}

  @Post()
  @ApiOperation({ summary: 'Start a lesson session and get its item queue' })
  async create(
    @Headers() headers: Record<string, unknown>,
    @Body(new ZodValidationPipe(CreateSessionRequest)) body: CreateSessionRequest,
  ): Promise<CreateSessionResponse> {
    const userId = devLearnerId(headers);
    // Account age decides the hearts grace (`02 §5.4`). The real value comes from
    // the identity row with T-019; until then a dev learner is treated as new,
    // which is the conservative reading — it never costs a heart.
    return this.learn.createSession(userId, 0, body);
  }

  /**
   * `Idempotency-Key` is required: an offline replay that submits the same answer
   * twice must not append two reviews and schedule the card twice (`05 §4.3`).
   */
  @Post(':sessionId/answers')
  @Idempotent()
  @ApiOperation({ summary: 'Submit one answer' })
  async answer(
    @Headers() headers: Record<string, unknown>,
    @Param('sessionId') sessionId: string,
    @Body(new ZodValidationPipe(SubmitAnswerRequest)) body: SubmitAnswerRequest,
  ): Promise<SubmitAnswerResponse> {
    const userId = devLearnerId(headers);
    const key = headers['idempotency-key'];
    return this.learn.submitAnswer(userId, sessionId, body, typeof key === 'string' ? key : null);
  }
}
