/**
 * Entitlements — `08 §6`, invariant I8: a client never grants itself a feature.
 *
 * The per-tier values `08 §6` tables, and the one pure function that decides what a
 * learner gets. `08 §6` rule 3: entitlements are RECOMPUTED, never incrementally
 * patched, so a bug is always fixed by re-running this. 9999 means unlimited, as
 * `08 §6` writes it. Shapes match `EntitlementFeatures` in `packages/schemas`.
 */
export interface EntitlementValues {
  readonly adsFree: boolean;
  readonly unlimitedHearts: boolean;
  readonly speechQuotaPerDay: number;
  readonly writingQuotaPerDay: number;
  readonly addaQuotaPerDay: number;
  readonly ieltsMocksUnlimited: boolean;
  readonly ieltsPracticePerDay: number;
  readonly activeJourneys: number;
  readonly tournamentHostPerWeek: number;
  readonly tournamentHostAdGrantsPerWeek: number;
  readonly offlinePacks: number;
  readonly fullHistory: boolean;
  readonly vacationMode: boolean;
  readonly exclusiveCosmetics: boolean;
  readonly monthlyFreezes: number;
}

export const ENTITLEMENTS = {
  free: {
    adsFree: false,
    unlimitedHearts: false,
    speechQuotaPerDay: 20,
    writingQuotaPerDay: 2,
    addaQuotaPerDay: 2,
    ieltsMocksUnlimited: false,
    ieltsPracticePerDay: 3,
    activeJourneys: 1,
    tournamentHostPerWeek: 3,
    tournamentHostAdGrantsPerWeek: 3,
    // Offline download is a Super feature — founder decision AQ32, 2026-12-05 (was 2).
    offlinePacks: 0,
    fullHistory: false,
    vacationMode: false,
    exclusiveCosmetics: false,
    monthlyFreezes: 0,
  },
  super: {
    adsFree: true,
    unlimitedHearts: true,
    speechQuotaPerDay: 200,
    writingQuotaPerDay: 20,
    addaQuotaPerDay: 20,
    ieltsMocksUnlimited: true,
    ieltsPracticePerDay: 9999,
    activeJourneys: 2,
    tournamentHostPerWeek: 9999,
    tournamentHostAdGrantsPerWeek: 0,
    offlinePacks: 9999,
    fullHistory: true,
    vacationMode: true,
    exclusiveCosmetics: true,
    monthlyFreezes: 2,
  },
} as const satisfies Record<'free' | 'super', EntitlementValues>;

/** `08 §6` rule 4: full access for 3 days after a failed or missed renewal. */
export const ENTITLEMENT_GRACE_MS = 3 * 86_400_000;

export interface PaidPeriod {
  readonly source: 'subscription' | 'promo' | 'comp' | 'family' | 'trial';
  readonly expiresAtMs: number;
}

export interface EntitlementDecision {
  readonly tier: 'free' | 'super';
  readonly features: EntitlementValues;
  readonly source: PaidPeriod['source'] | 'none';
  readonly expiresAtMs: number | null;
  readonly graceUntilMs: number | null;
}

/**
 * What a learner gets right now, from every paid period they hold. The latest-ending
 * live one wins; an expired one still grants Super for the grace window. v0.1 has no
 * payments (`20 §4`), so callers pass `[]` and every learner is free.
 */
export function entitlementsFor(
  periods: readonly PaidPeriod[],
  nowMs: number,
): EntitlementDecision {
  let best: PaidPeriod | null = null;
  for (const p of periods) {
    if (p.expiresAtMs + ENTITLEMENT_GRACE_MS <= nowMs) continue;
    if (best === null || p.expiresAtMs > best.expiresAtMs) best = p;
  }
  if (best === null) {
    return {
      tier: 'free',
      features: ENTITLEMENTS.free,
      source: 'none',
      expiresAtMs: null,
      graceUntilMs: null,
    };
  }
  const inGrace = best.expiresAtMs <= nowMs;
  return {
    tier: 'super',
    features: ENTITLEMENTS.super,
    source: best.source,
    expiresAtMs: best.expiresAtMs,
    graceUntilMs: inGrace ? best.expiresAtMs + ENTITLEMENT_GRACE_MS : null,
  };
}
