/**
 * When the outbox is sent — `05 §8.2`: "on connectivity, on app foreground, every
 * 60 s". A backoff shorter than the timer is honoured too, so a failed batch is
 * retried when `outbox.ts` said, not up to a minute later.
 *
 * Everything outside is injected (`SyncLoopDeps`), so the triggers run in Vitest with
 * fake timers and no React Native.
 */
import { C } from '@boro/learning-engine';
import type { SyncBatchResponse } from '@boro/schemas';
import type { FlushResult } from './outbox';

export interface DrainOutcome {
  readonly last: FlushResult;
  readonly response: SyncBatchResponse | null;
}

export interface SyncLoopDeps {
  /** One drain; concurrent callers share it (`syncOutbox` is single-flight). */
  readonly sync: () => Promise<DrainOutcome>;
  /** Fires with `true` whenever the app comes to the foreground. */
  readonly onForeground: (listener: () => void) => () => void;
  /** Fires on every connectivity change; `isOffline` says which way. */
  readonly onConnectivity: (listener: () => void) => () => void;
  readonly isOffline: () => boolean;
  readonly now: () => number;
  readonly setTimer: (run: () => void, ms: number) => unknown;
  readonly clearTimer: (handle: unknown) => void;
  /** After a batch reached the server: the server's totals are now the truth (I8). */
  readonly onSynced: (response: SyncBatchResponse) => void;
  /** A drain that threw (e.g. the database could not open). Never rethrown. */
  readonly onError: (err: unknown) => void;
}

export interface SyncLoop {
  /** Runs once now, then on every trigger until `stop`. */
  start(): void;
  stop(): void;
}

export function createSyncLoop(deps: SyncLoopDeps): SyncLoop {
  let running = false;
  let interval: unknown = null;
  let retry: unknown = null;
  const unsubscribe: (() => void)[] = [];

  const clearRetry = (): void => {
    if (retry !== null) deps.clearTimer(retry);
    retry = null;
  };

  const tick = async (): Promise<void> => {
    if (!running) return;
    try {
      const { last, response } = await deps.sync();
      if (response !== null) deps.onSynced(response);
      if (!running) return;
      clearRetry();
      const retryAt = last.kind === 'waiting' || last.kind === 'failed' ? last.retryAt : null;
      // Only a retry sooner than the timer needs its own; the timer covers the rest.
      if (retryAt !== null && retryAt - deps.now() < C.sync.intervalMs) {
        retry = deps.setTimer(
          () => {
            retry = null;
            void tick();
          },
          Math.max(0, retryAt - deps.now()),
        );
      }
    } catch (err: unknown) {
      deps.onError(err);
    }
  };

  const every = (): void => {
    void tick();
    interval = deps.setTimer(every, C.sync.intervalMs);
  };

  return {
    start() {
      if (running) return;
      running = true;
      unsubscribe.push(deps.onForeground(() => void tick()));
      unsubscribe.push(
        deps.onConnectivity(() => {
          // Back online: whatever queued while the radio was off can go now.
          if (!deps.isOffline()) void tick();
        }),
      );
      every();
    },
    stop() {
      running = false;
      for (const off of unsubscribe.splice(0)) off();
      if (interval !== null) deps.clearTimer(interval);
      interval = null;
      clearRetry();
    },
  };
}
