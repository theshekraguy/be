import { Controller, Get, Inject, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  VocabPackWordsQuery,
  type VocabDeckResponse,
  type VocabPacksResponse,
  type VocabPackWordsResponse,
} from '@boro/schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { VocabService } from './vocab.service.js';
import { VOCAB_SERVICE } from './vocab.tokens.js';

/** `03 LB-3`, AQ29: pack browser and pack words; P114: the pack as a deck. Read-only. */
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

  /**
   * P114: the pack as a study deck — due cards, then unstarted words. Read-only;
   * answers go to `POST /v1/review/cards/{id}/grade` and
   * `POST /v1/review/senses/{senseId}/grade`.
   */
  @Get('packs/:slug/deck')
  @ApiOperation({ summary: "This pack's due cards and next new words, each with an exercise" })
  async deck(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Param('slug') slug: string,
  ): Promise<VocabDeckResponse> {
    return this.vocab.deck(learner.userId, slug);
  }
}
