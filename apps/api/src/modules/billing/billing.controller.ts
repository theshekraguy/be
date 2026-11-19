import { Controller, Get, Header, Inject, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Entitlements } from '@boro/schemas';
import { AuthGuard, CurrentLearner } from '../auth/auth.guard.js';
import type { AuthenticatedLearner } from '../auth/auth.service.js';
import type { BillingService } from './billing.service.js';
import { BILLING_SERVICE } from './billing.tokens.js';

/** `08 §6`: the learner's entitlements. Clients cache 60 s and re-check before a metered action. */
@ApiTags('billing')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller({ path: 'billing', version: '1' })
export class BillingController {
  constructor(@Inject(BILLING_SERVICE) private readonly billing: BillingService) {}

  @Get('entitlements')
  // `05 §4.3`: user endpoints are no-store; the client keeps its own 60 s cache.
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: "This learner's tier and features — the only source of truth (I8)" })
  entitlements(@CurrentLearner() learner: AuthenticatedLearner): Entitlements {
    return this.billing.entitlements(learner.userId);
  }
}
