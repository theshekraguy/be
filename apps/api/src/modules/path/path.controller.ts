import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PathResponse } from '@boro/schemas';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { PathService } from './path.service.js';
import { PATH_SERVICE } from './path.tokens.js';

/** `03 PA-1`, AQ15: the unit map with each lesson's node state. Read-only. */
@ApiTags('learn')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'learn/path', version: '1' })
export class PathController {
  constructor(@Inject(PATH_SERVICE) private readonly paths: PathService) {}

  @Get()
  @ApiOperation({ summary: 'Units and lessons in teaching order, complete / current / locked' })
  async get(@CurrentLearner() learner: AuthenticatedLearner): Promise<PathResponse> {
    return this.paths.path(learner.userId);
  }
}
