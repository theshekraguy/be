import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AchievementsResponse } from '@boro/schemas';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { AchievementsService } from './achievements.service.js';
import { ACHIEVEMENTS_SERVICE } from './achievements.tokens.js';

/** `03 GM-10`: the learner's achievements. Read-only; unlocks happen after rewards. */
@ApiTags('achievements')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'achievements', version: '1' })
export class AchievementsController {
  constructor(@Inject(ACHIEVEMENTS_SERVICE) private readonly achievements: AchievementsService) {}

  @Get()
  @ApiOperation({ summary: 'Every achievement, with when this learner unlocked it' })
  async list(@CurrentLearner() learner: AuthenticatedLearner): Promise<AchievementsResponse> {
    return this.achievements.list(learner.userId);
  }
}
