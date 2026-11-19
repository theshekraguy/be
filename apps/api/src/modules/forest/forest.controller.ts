import { Controller, Get, Inject, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CursorQuery, type ForestResponse, type JournalResponse } from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { ForestService } from './forest.service.js';
import { FOREST_SERVICE } from './forest.tokens.js';

/** `05 §4.4`, `03 §7`: the learner's forest and each tree's word journal. Read-only. */
@ApiTags('forest')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'forest', version: '1' })
export class ForestController {
  constructor(@Inject(FOREST_SERVICE) private readonly forest: ForestService) {}

  @Get()
  @ApiOperation({ summary: 'The forest: score, trees, the growing tree' })
  async get(@CurrentLearner() learner: AuthenticatedLearner): Promise<ForestResponse> {
    return this.forest.forest(learner.userId);
  }

  @Get('trees/:treeId/journal')
  @ApiOperation({ summary: "A tree's word journal, newest first, cursor-paginated" })
  async journal(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Param('treeId') treeId: string,
    @Query(new ZodValidationPipe(CursorQuery)) query: CursorQuery,
  ): Promise<JournalResponse> {
    return this.forest.journal(learner.userId, treeId, query);
  }
}
