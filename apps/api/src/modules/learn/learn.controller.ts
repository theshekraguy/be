import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CompleteSessionRequest,
  CreateSessionRequest,
  SubmitAnswerRequest,
  type CompleteSessionResponse,
  type CreateSessionResponse,
  type SubmitAnswerResponse,
} from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { Idempotent } from '../../common/decorators/idempotent.decorator.js';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { LearnService } from './learn.service.js';
import { LEARN_SERVICE } from './learn.tokens.js';

/** `05 §4.4`: create, answer and complete a lesson session. */
@ApiTags('learn')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'learn/lesson-sessions', version: '1' })
export class LearnController {
  constructor(@Inject(LEARN_SERVICE) private readonly learn: LearnService) {}

  /**
   * `Idempotency-Key` is required (T-026, `05 §4.3`): a retried start on a flaky
   * connection must return the same session, not open a second one.
   */
  @Post()
  @Idempotent()
  @ApiOperation({ summary: 'Start a lesson session and get its item queue' })
  async create(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Headers('idempotency-key') key: string,
    @Body(new ZodValidationPipe(CreateSessionRequest)) body: CreateSessionRequest,
  ): Promise<CreateSessionResponse> {
    // Whole days from this timestamp decide the hearts grace (`02 §5.4`).
    return this.learn.createSession(learner.userId, learner.createdAt, body, key);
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
    return this.learn.submitAnswer(learner.userId, sessionId, body, key ?? null, learner.createdAt);
  }

  /**
   * `Idempotency-Key` is required: this awards XP, GP, pearls and a streak day, and an
   * offline outbox replays it (`05 §4.3`). The database claim is the real guard; the
   * key lets a retry get the original response back instead of a 409.
   */
  @Post(':sessionId/complete')
  @HttpCode(200)
  @Idempotent()
  @ApiOperation({ summary: 'Complete a lesson session and receive what it earned' })
  async complete(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Headers('idempotency-key') key: string,
    @Param('sessionId') sessionId: string,
    @Body(new ZodValidationPipe(CompleteSessionRequest)) body: CompleteSessionRequest,
  ): Promise<CompleteSessionResponse> {
    return this.learn.completeSession(learner.userId, sessionId, body, key);
  }
}
