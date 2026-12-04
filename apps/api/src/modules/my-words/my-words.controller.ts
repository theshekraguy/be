import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CaptureMyWordRequest,
  CursorQuery,
  MyWordLookupRequest,
  Uuid,
  type CaptureMyWordResponse,
  type MyWordListResponse,
  type MyWordLookupResponse,
  type MyWordsDeckResponse,
  type RemoveMyWordResponse,
} from '@boro/schemas';
import { Idempotent } from '../../common/decorators/idempotent.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { MyWordsService } from './my-words.service.js';
import { MY_WORDS_SERVICE } from './my-words.tokens.js';

/**
 * My Words (নিজের শব্দ) — `02 §6.6`, `03 RV-4`, `20 RV-4`, T-046.
 *
 * The device names every capture, so the same `PUT` can be replayed from the offline
 * outbox (`word.capture`, `05 §8.1`). Capture and remove require `Idempotency-Key`
 * (`05 §4.3`). Static routes (`lookup`, `deck`) are declared before `:captureId`.
 */
@ApiTags('my-words')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'my-words', version: '1' })
export class MyWordsController {
  constructor(@Inject(MY_WORDS_SERVICE) private readonly myWords: MyWordsService) {}

  @Get()
  @ApiOperation({ summary: "The learner's captured words, newest first" })
  async list(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Query(new ZodValidationPipe(CursorQuery)) query: CursorQuery,
  ): Promise<MyWordListResponse> {
    return this.myWords.list(learner.userId, query);
  }

  /** A read: POST only so a pasted sentence stays out of URLs and their logs. */
  @Post('lookup')
  @HttpCode(200)
  @ApiOperation({ summary: 'The words of a text, each with our gloss when we have it' })
  async lookup(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Body(new ZodValidationPipe(MyWordLookupRequest)) body: MyWordLookupRequest,
  ): Promise<MyWordLookupResponse> {
    return this.myWords.lookup(learner.userId, body);
  }

  /** P123: answers go to the review routes, as a pack deck's do (P114). Read-only. */
  @Get('deck')
  @ApiOperation({ summary: 'Due cards on captured words, then captured words not yet started' })
  async deck(@CurrentLearner() learner: AuthenticatedLearner): Promise<MyWordsDeckResponse> {
    return this.myWords.deck(learner.userId);
  }

  @Put(':captureId')
  @Idempotent()
  @ApiOperation({ summary: 'Capture a word under the device id; matched or stored pending' })
  async capture(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Param('captureId', new ZodValidationPipe(Uuid)) captureId: string,
    @Body(new ZodValidationPipe(CaptureMyWordRequest)) body: CaptureMyWordRequest,
  ): Promise<CaptureMyWordResponse> {
    return this.myWords.capture(learner.userId, captureId, body);
  }

  @Delete(':captureId')
  @HttpCode(200)
  @Idempotent()
  @ApiOperation({ summary: 'Remove a word from My Words; its SRS card stays' })
  async remove(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Param('captureId', new ZodValidationPipe(Uuid)) captureId: string,
  ): Promise<RemoveMyWordResponse> {
    return this.myWords.remove(learner.userId, captureId);
  }
}
