import { entitlementsFor, type Clock } from '@boro/learning-engine';
import { Entitlements } from '@boro/schemas';
import { parseOwnResponse } from '../learn/learn.service.js';

/**
 * Entitlements — ring 2. `08 §6`, I8, T-056.
 *
 * `GET /v1/billing/entitlements` is the ONLY source of truth for premium. v0.1 sells
 * nothing (`20 §4`), so no learner holds a paid period and the engine's recompute
 * returns the free tier — but it is the engine's answer, not a constant here, so
 * adding Super later is a change to what this passes in, not to any screen.
 */
export class BillingService {
  constructor(private readonly clock: Clock) {}

  entitlements(_userId: string): Entitlements {
    // TODO(T-0xx payments): load this learner's subscriptions, promos and comps.
    const d = entitlementsFor([], this.clock.now());
    return parseOwnResponse(Entitlements, {
      tier: d.tier,
      features: d.features,
      source: d.source,
      expiresAt: d.expiresAtMs === null ? null : new Date(d.expiresAtMs).toISOString(),
      graceUntil: d.graceUntilMs === null ? null : new Date(d.graceUntilMs).toISOString(),
    });
  }
}
