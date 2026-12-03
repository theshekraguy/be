import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { C } from '@boro/learning-engine';
import type { SyncBatchResponse } from '@boro/schemas';
import type { FlushResult } from '../outbox';
import { createSyncLoop, type DrainOutcome, type SyncLoopDeps } from '../syncLoop';

const RESPONSE: SyncBatchResponse = {
  results: [],
  authoritative: { xpTotal: 1, pearls: 0, streakLength: 1, activeTreeGp: 0 },
  serverTime: '2026-12-04T00:00:00.000Z',
};

function harness(outcomes: (() => DrainOutcome | Promise<DrainOutcome>)[] = []) {
  const foreground = new Set<() => void>();
  const network = new Set<() => void>();
  let offline = false;
  const synced: SyncBatchResponse[] = [];
  const errors: unknown[] = [];
  let calls = 0;
  const empty: DrainOutcome = { last: { kind: 'empty' }, response: null };
  const deps: SyncLoopDeps = {
    sync: async () => {
      const next = outcomes[calls++];
      return next === undefined ? empty : next();
    },
    onForeground: (l) => {
      foreground.add(l);
      return () => foreground.delete(l);
    },
    onConnectivity: (l) => {
      network.add(l);
      return () => network.delete(l);
    },
    isOffline: () => offline,
    now: () => Date.now(),
    setTimer: (run, ms) => setTimeout(run, ms),
    clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    onSynced: (r) => synced.push(r),
    onError: (e) => errors.push(e),
  };
  return {
    loop: createSyncLoop(deps),
    calls: () => calls,
    synced,
    errors,
    foreground: () => foreground.forEach((l) => l()),
    setOffline: (v: boolean) => {
      offline = v;
      network.forEach((l) => l());
    },
    listeners: () => foreground.size + network.size,
  };
}

const flushPromises = () => vi.advanceTimersByTimeAsync(0);

describe('createSyncLoop', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse('2026-12-04T06:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('runs at start and then every C.sync.intervalMs', async () => {
    const h = harness();
    h.loop.start();
    await flushPromises();
    expect(h.calls()).toBe(1);
    await vi.advanceTimersByTimeAsync(C.sync.intervalMs);
    expect(h.calls()).toBe(2);
    await vi.advanceTimersByTimeAsync(C.sync.intervalMs);
    expect(h.calls()).toBe(3);
    h.loop.stop();
  });

  it('runs on foreground, and when the connection comes back but not when it drops', async () => {
    const h = harness();
    h.loop.start();
    await flushPromises();
    h.foreground();
    await flushPromises();
    expect(h.calls()).toBe(2);
    h.setOffline(true);
    await flushPromises();
    expect(h.calls()).toBe(2);
    h.setOffline(false);
    await flushPromises();
    expect(h.calls()).toBe(3);
    h.loop.stop();
  });

  it('hands every response to onSynced', async () => {
    const h = harness([
      () => ({
        last: { kind: 'sent', response: RESPONSE, done: 1, quarantined: 0, remaining: 0 },
        response: RESPONSE,
      }),
    ]);
    h.loop.start();
    await flushPromises();
    expect(h.synced).toEqual([RESPONSE]);
    h.loop.stop();
  });

  it('retries at the backoff time when it is sooner than the timer', async () => {
    const failed: FlushResult = { kind: 'failed', code: 'NETWORK', retryAt: Date.now() + 2_000 };
    const h = harness([() => ({ last: failed, response: null })]);
    h.loop.start();
    await flushPromises();
    expect(h.calls()).toBe(1);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(h.calls()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.calls()).toBe(2);
    h.loop.stop();
  });

  it('leaves a backoff longer than the timer to the timer', async () => {
    const waiting: FlushResult = { kind: 'waiting', retryAt: Date.now() + 5 * C.sync.intervalMs };
    const h = harness([() => ({ last: waiting, response: null })]);
    h.loop.start();
    await flushPromises();
    await vi.advanceTimersByTimeAsync(C.sync.intervalMs);
    expect(h.calls()).toBe(2);
    h.loop.stop();
  });

  it('reports a failed drain and keeps running', async () => {
    const h = harness([
      () => {
        throw new Error('sqlite unavailable');
      },
    ]);
    h.loop.start();
    await flushPromises();
    expect(h.errors).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(C.sync.intervalMs);
    expect(h.calls()).toBe(2);
    h.loop.stop();
  });

  it('stops: no timer, no listener, and a second start is a no-op until then', async () => {
    const h = harness();
    h.loop.start();
    h.loop.start();
    await flushPromises();
    expect(h.calls()).toBe(1);
    expect(h.listeners()).toBe(2);
    h.loop.stop();
    expect(h.listeners()).toBe(0);
    await vi.advanceTimersByTimeAsync(3 * C.sync.intervalMs);
    h.foreground();
    await flushPromises();
    expect(h.calls()).toBe(1);
  });
});
