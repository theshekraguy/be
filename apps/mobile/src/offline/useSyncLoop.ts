/**
 * Mounts the outbox sync loop for the app's lifetime (`05 §8.2`). The adapters are
 * React Native's `AppState` and the app-wide connectivity signal; the rules are in
 * `syncLoop.ts`.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { connectivity } from '../net/connectivity';
import { syncOutbox } from './outboxSync';
import { createSyncLoop } from './syncLoop';

export function useSyncLoop(): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    const loop = createSyncLoop({
      sync: syncOutbox,
      onForeground: (listener) => {
        const sub = AppState.addEventListener('change', (state) => {
          if (state === 'active') listener();
        });
        return () => sub.remove();
      },
      onConnectivity: connectivity.subscribe,
      isOffline: connectivity.isOffline,
      now: () => Date.now(),
      setTimer: (run, ms) => setTimeout(run, ms),
      clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
      // The server's totals replace what the device showed while offline (I8, `05 §8.3`).
      onSynced: () => {
        void queryClient.invalidateQueries();
      },
      // Mobile has no structured logger yet (`analytics.ts` notes T-005). Nothing is
      // lost: the rows stay queued and the next trigger tries again.
      onError: () => undefined,
    });
    loop.start();
    return () => loop.stop();
  }, [queryClient]);
}
