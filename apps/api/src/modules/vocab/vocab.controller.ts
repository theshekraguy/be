import { Controller, Get, Inject, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  VocabPackWordsQuery,
  type VocabPacksResponse,
  type VocabPackWordsResponse,
} from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { VocabService } from './vocab.service.js';
import { VOCAB_SERVICE } from './vocab.tokens.js';

/** `03 LB-3`, AQ29: pack browser and pack words. Read-only. */
@ApiTags('vocab')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'vocab', version: '1' })
export class VocabController {
  constructor(@Inject(VOCAB_SERVICE) private readonly vocab: VocabService) {}

  @Get('packs')
  @ApiOperation({ summary: 'Every live vocabulary pack with this learner progress counts' })
  async packs(@CurrentLearner() learner: AuthenticatedLearner): Promise<VocabPacksResponse> {
    return this.vocab.packs(learner.userId);
  }

  @Get('packs/:slug/words')
  @ApiOperation({ summary: 'Live words in a pack, keyset-paginated, with mnemonic view fields' })
  async packWords(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Param('slug') slug: string,
    @Query(new ZodValidationPipe(VocabPackWordsQuery)) query: VocabPackWordsQuery,
  ): Promise<VocabPackWordsResponse> {
    return this.vocab.packWords(learner.userId, slug, query);
  }
}
