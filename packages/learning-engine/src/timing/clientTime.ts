import type { Clock } from '../clock.js';
import { C } from '../constants.js';

const DAY_MS = 86_400_000;

/**
 * The oldest a client time may be: `C.time.maxClientLagDays` before the server's now.
 * `05 §16` AQ30, `24 §5` P131.
 */
export const MAX_CLIENT_LAG_MS = C.time.maxClientLagDays * DAY_MS;

/**
 * Which way a client time was moved to bring it inside the window, if at all.
 * `ahead` — after the server's now (a clock set forward); `behind` — more than the
 * lag before it (a clock set back, or an outbox that waited too long); `invalid` — not
 * a time at all, read as the server's now.
 */
export type ClientTimeClamp = 'none' | 'ahead' | 'behind' | 'invalid';

export interface BoundedClientTime {
  /** The instant the server uses for the event: its local day, its schedule, its row. */
  readonly atMs: number;
  readonly clamped: ClientTimeClamp;
  /** The client's time minus `atMs`; 0 when nothing was clamped. */
  readonly offByMs: number;
}

/**
 * AQ30 (founder, 2026-12-05): the time of a learner's event, as the device reported it,
 * bounded to `[serverNow − C.time.maxClientLagDays, serverNow]`.
 *
 * The device's clock is the learner's: it says on which local day a lesson finished,
 * so an offline lesson at 23:50 lands on the day it was done (P39, I2). It is also
 * the learner's to change. Bounded above, a clock set forward earns nothing early;
 * bounded below, a clock set back cannot reach a missed day older than the window.
 *
 * The event is **clamped, never refused**: an outbox that waited longer than the
 * window is still real learning, and I4 forbids turning absence into loss. Its
 * review and its XP stand, on the oldest day the window allows.
 *
 * Its local day is still `localDate(atMs, the event's own recorded offset)` — never
 * the device's current timezone (CLAUDE.md §5).
 */
export function boundClientTime(clientMs: number, clock: Clock): BoundedClientTime {
  const nowMs = clock.now();
  if (!Number.isFinite(clientMs)) return { atMs: nowMs, clamped: 'invalid', offByMs: 0 };
  if (clientMs > nowMs) return { atMs: nowMs, clamped: 'ahead', offByMs: clientMs - nowMs };
  const oldestMs = nowMs - MAX_CLIENT_LAG_MS;
  if (clientMs < oldestMs) {
    return { atMs: oldestMs, clamped: 'behind', offByMs: clientMs - oldestMs };
  }
  return { atMs: clientMs, clamped: 'none', offByMs: 0 };
}
