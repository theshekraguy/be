import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ClaimChestRequest,
  DailyQuestsQuery,
  type ClaimChestResponse,
  type DailyQuestsResponse,
} from '@boro/schemas';
import type { z } from 'zod';
import { Idempotent } from '../../common/decorators/idempotent.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { QuestsService } from './quests.service.js';
import { QUESTS_SERVICE } from './quests.tokens.js';

type DailyQuestsParams = z.infer<typeof DailyQuestsQuery>;

/** Daily quests and their chest — `07 §9.6`, `03 GM-8`, T-038b. */
@ApiTags('quests')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'quests', version: '1' })
export class QuestsController {
  constructor(@Inject(QUESTS_SERVICE) private readonly quests: QuestsService) {}

  /** Assigns today's three on first read; progress is derived, never posted by the client. */
  @Get('today')
  @ApiOperation({ summary: "Today's quests, their progress and the chest" })
  async today(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Query(new ZodValidationPipe(DailyQuestsQuery)) query: DailyQuestsParams,
  ): Promise<DailyQuestsResponse> {
    return this.quests.today(learner.userId, query.tzOffsetMinutes);
  }

  /** Awards pearls and GP, so `Idempotency-Key` is required (`05 §4.3`). */
  @Post('chest/claim')
  @HttpCode(200)
  @Idempotent()
  @ApiOperation({ summary: "Open today's chest once every quest is complete" })
  async claim(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Headers('idempotency-key') key: string,
    @Body(new ZodValidationPipe(ClaimChestRequest)) body: ClaimChestRequest,
  ): Promise<ClaimChestResponse> {
    return this.quests.claimChest(learner.userId, body, key);
  }
}
