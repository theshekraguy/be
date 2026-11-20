import { ApiError } from '../api/errors';

/**
 * One app-wide answer to "are we offline?" (`04 §6.11`). Offline is ONE banner,
 * not a "try again" card per section: home has five reads, and with the radio off
 * all five failed and stacked five cards (founder phone pass, 2026-11-21).
 *
 * The signal comes from the requests themselves — a network failure or timeout
 * marks the app offline, any success marks it online — so no new dependency is
 * needed to watch the radio.
 */

export type Outcome = 'ok' | 'network' | 'other';

/** A request that never reached the server, as opposed to one the server refused. */
export function isNetworkFailure(err: unknown): boolean {
  return err instanceof ApiError && (err.code === 'NETWORK' || err.code === 'TIMEOUT');
}

export function outcomeOf(err: unknown): Outcome {
  return isNetworkFailure(err) ? 'network' : 'other';
}

export interface Connectivity {
  readonly isOffline: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
  /** A server error says nothing about the network, so it leaves the state as it is. */
  readonly report: (outcome: Outcome) => void;
}

export function createConnectivity(): Connectivity {
  let offline = false;
  const listeners = new Set<() => void>();
  return {
    isOffline: () => offline,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    report: (outcome) => {
      const next = outcome === 'network' ? true : outcome === 'ok' ? false : offline;
      if (next === offline) return;
      offline = next;
      for (const listener of listeners) listener();
    },
  };
}

/** The app's one instance, fed by the query client's caches in `app/_layout.tsx`. */
export const connectivity = createConnectivity();
