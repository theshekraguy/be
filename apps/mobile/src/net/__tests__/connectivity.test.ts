import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import {
  DEVICE_READ,
  createConnectivity,
  isNetworkFailure,
  outcomeOf,
  reachedNetwork,
} from '../connectivity';

describe('connectivity (04 §6.11 — one offline banner)', () => {
  it('treats only a request that never arrived as a network failure', () => {
    expect(isNetworkFailure(new ApiError('NETWORK', 0))).toBe(true);
    expect(isNetworkFailure(new ApiError('TIMEOUT', 0))).toBe(true);
    expect(isNetworkFailure(new ApiError('INTERNAL', 500))).toBe(false);
    expect(isNetworkFailure(new Error('boom'))).toBe(false);
    expect(outcomeOf(new ApiError('NETWORK', 0))).toBe('network');
    expect(outcomeOf(null)).toBe('other');
  });

  it('goes offline on a network failure and back online on any success', () => {
    const c = createConnectivity();
    expect(c.isOffline()).toBe(false);
    c.report('network');
    expect(c.isOffline()).toBe(true);
    c.report('ok');
    expect(c.isOffline()).toBe(false);
  });

  it('leaves the state alone on a server error', () => {
    const c = createConnectivity();
    c.report('network');
    c.report('other');
    expect(c.isOffline()).toBe(true);
    c.report('ok');
    c.report('other');
    expect(c.isOffline()).toBe(false);
  });

  it('notifies once per change, not once per failed request', () => {
    const c = createConnectivity();
    const listener = vi.fn();
    const stop = c.subscribe(listener);
    c.report('network');
    c.report('network');
    c.report('network');
    expect(listener).toHaveBeenCalledTimes(1);
    c.report('ok');
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    c.report('network');
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('reachedNetwork', () => {
  // A read of the outbox succeeds with the radio off; it must not end the offline banner.
  it('leaves device reads out of the network signal', () => {
    expect(reachedNetwork(DEVICE_READ)).toBe(false);
    expect(reachedNetwork(undefined)).toBe(true);
    expect(reachedNetwork({ other: true })).toBe(true);
  });
});
