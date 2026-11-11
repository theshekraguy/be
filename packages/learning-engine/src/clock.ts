/**
 * The engine takes time as a dependency — it never reads the wall clock.
 *
 * This is not a testability nicety (CLAUDE.md §3.2). The engine runs twice, once on
 * the server and once on the device while offline, and both runs must produce the
 * identical result from identical inputs. A `Date.now()` anywhere inside makes the
 * two runs differ by the network round-trip, and a learner's XP goes down after sync.
 *
 * A lint rule enforces this (`eslint.config.mjs`): `Date.now`, `new Date()`,
 * `Math.random`, timers and `fetch` are all errors inside `src/`.
 */
export interface Clock {
  /** The current instant, as epoch milliseconds. */
  now(): number;
}

/** A clock pinned to one instant. The only clock the tests use. */
export function fixedClock(at: Date | number): Clock {
  const ms = typeof at === 'number' ? at : at.getTime();
  return { now: () => ms };
}

/**
 * A clock that reads the host's wall clock. Ring 2 constructs this and passes it in;
 * the engine never constructs one itself, which is why it lives behind a factory
 * rather than being a module-level singleton.
 */
export function systemClock(nowFn: () => number): Clock {
  return { now: nowFn };
}
