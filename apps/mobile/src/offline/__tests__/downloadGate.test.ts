import { describe, expect, it } from 'vitest';
import { ENTITLEMENTS, entitlementsFor } from '@boro/learning-engine';
import type { Entitlements } from '@boro/schemas';
import { ApiError } from '../../api/errors';
import { downloadFailureKey, downloadGate } from '../downloadGate';

const NOW = Date.parse('2026-12-05T10:00:00Z');

/** The server's answer for a learner holding these periods, as `/v1/billing/entitlements` builds it. */
function entitlements(periods: Parameters<typeof entitlementsFor>[0]): Entitlements {
  const d = entitlementsFor(periods, NOW);
  return {
    tier: d.tier,
    features: d.features,
    source: d.source,
    expiresAt: d.expiresAtMs === null ? null : new Date(d.expiresAtMs).toISOString(),
    graceUntil: d.graceUntilMs === null ? null : new Date(d.graceUntilMs).toISOString(),
  };
}

describe('downloadGate — AQ32, offline download is a Super feature', () => {
  it('explains Super to a free learner', () => {
    expect(ENTITLEMENTS.free.offlinePacks).toBe(0);
    expect(downloadGate(entitlements([]))).toBe('super_only');
  });

  it('lets a Super learner download (a comp, as v0.1 grants one)', () => {
    expect(downloadGate(entitlements([{ source: 'comp', expiresAtMs: NOW + 86_400_000 }]))).toBe(
      'allowed',
    );
  });

  it('is unknown until the entitlements arrive', () => {
    expect(downloadGate(undefined)).toBe('unknown');
  });
});

describe('downloadFailureKey', () => {
  it('says "check your connection" only for a network failure', () => {
    expect(downloadFailureKey(new ApiError('NETWORK', 0))).toBe('offline.failed');
    expect(downloadFailureKey(new ApiError('TIMEOUT', 0))).toBe('offline.failed');
  });

  it('explains Super when the server refuses the plan (stale entitlements)', () => {
    expect(downloadFailureKey(new ApiError('ENTITLEMENT_REQUIRED', 402))).toBe(
      'offline.superOnlyBody',
    );
  });

  it('calls anything else a unit that cannot be downloaded yet', () => {
    expect(downloadFailureKey(new ApiError('CONTENT_PACK_NOT_FOUND', 404))).toBe(
      'offline.unavailable',
    );
  });
});
