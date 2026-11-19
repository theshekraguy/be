import { Body, Controller, HttpCode, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  PlacementAnswerRequest,
  Uuid,
  type PlacementAnswerResponse,
  type PlacementStartResponse,
} from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { PlacementService } from './placement.service.js';
import { PLACEMENT_SERVICE } from './placement.tokens.js';

/**
 * `03 ON-4`, `20 §6.2`, AQ19. Nothing here awards XP, GP or pearls, so there is no
 * `Idempotency-Key`: `start` resumes the open attempt and a repeated answer changes
 * nothing.
 */
@ApiTags('assess')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'assess/placement', version: '1' })
export class PlacementController {
  constructor(@Inject(PLACEMENT_SERVICE) private readonly placement: PlacementService) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Start the placement test, or resume the unfinished one' })
  async start(@CurrentLearner() learner: AuthenticatedLearner): Promise<PlacementStartResponse> {
    return this.placement.start(learner.userId);
  }

  @Post(':attemptId/answers')
  @HttpCode(200)
  @ApiOperation({ summary: 'Answer the next placement item; ends with the placement result' })
  async answer(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Param('attemptId', new ZodValidationPipe(Uuid)) attemptId: string,
    @Body(new ZodValidationPipe(PlacementAnswerRequest)) body: PlacementAnswerRequest,
  ): Promise<PlacementAnswerResponse> {
    return this.placement.answer(learner.userId, attemptId, body);
  }
}
