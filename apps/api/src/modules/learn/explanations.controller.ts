import { Controller, Get, Inject, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Uuid, type Explanation } from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard } from '../auth/auth.guard.js';
import type { LearnService } from './learn.service.js';
import { LEARN_SERVICE } from './learn.tokens.js';

/**
 * `GET /v1/learn/explanations/{id}` — the "বুঝিয়ে দাও" sheet (AQ28).
 *
 * A guest token works: the first lesson happens before an account exists. No
 * token is 401. The text is content, not a learner's private data.
 */
@ApiTags('learn')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'learn/explanations', version: '1' })
export class ExplanationsController {
  constructor(@Inject(LEARN_SERVICE) private readonly learn: LearnService) {}

  @Get(':id')
  @ApiOperation({ summary: 'A live skill explanation, in Bangla and English' })
  async get(@Param('id', new ZodValidationPipe(Uuid)) id: string): Promise<Explanation> {
    return this.learn.getExplanation(id);
  }
}
