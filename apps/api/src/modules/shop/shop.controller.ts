import { Body, Controller, Get, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  PurchaseCosmeticRequest,
  type PurchaseCosmeticResponse,
  type ShopResponse,
} from '@boro/schemas';
import { Idempotent } from '../../common/decorators/idempotent.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { ShopService } from './shop.service.js';
import { SHOP_SERVICE } from './shop.tokens.js';

/** The pearl shop (ইলিশ বাজার) — `03 MN-7`, `20 MN-7`, T-037. */
@ApiTags('shop')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'shop', version: '1' })
export class ShopController {
  constructor(@Inject(SHOP_SERVICE) private readonly shop: ShopService) {}

  @Get()
  @ApiOperation({ summary: 'Every cosmetic on sale, with ownership, and the pearl balance' })
  async list(@CurrentLearner() learner: AuthenticatedLearner): Promise<ShopResponse> {
    return this.shop.list(learner.userId);
  }

  /** Changes a balance, so `Idempotency-Key` is required (CLAUDE.md §5, `05 §4.3`). */
  @Post('purchases')
  @HttpCode(200)
  @Idempotent()
  @ApiOperation({ summary: 'Spend pearls on one cosmetic; online only' })
  async purchase(
    @CurrentLearner() learner: AuthenticatedLearner,
    @Body(new ZodValidationPipe(PurchaseCosmeticRequest)) body: PurchaseCosmeticRequest,
  ): Promise<PurchaseCosmeticResponse> {
    return this.shop.purchase(learner.userId, body);
  }
}
