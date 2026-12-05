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
 * lag before it (a clock set back, or an outbox that waited too long); `floor` — before
 * a server-recorded moment the event cannot precede (the session's start, the pack's
 * first download); `invalid` — not a time at all, read as the server's now.
 */
export type ClientTimeClamp = 'none' | 'ahead' | 'behind' | 'floor' | 'invalid';

export interface BoundedClientTime {
  /** The instant the server uses for the event: its local day, its schedule, its row. */
  readonly atMs: number;
  readonly clamped: ClientTimeClamp;
  /** The client's time minus `atMs`; 0 when nothing was clamped. */
  readonly offByMs: number;
}

/**
 * AQ30 (founder, 2026-12-05): the time of a learner's event, as the device reported it,
 * bounded to `[max(serverNow − C.time.maxClientLagDays, floorMs), serverNow]`.
 *
 * The device's clock is the learner's: it says on which local day a lesson finished,
 * so an offline lesson at 23:50 lands on the day it was done (P39, I2). It is also
 * the learner's to change. Bounded above, a clock set forward earns nothing early;
 * bounded below, a clock set back cannot reach a missed day older than the window.
 *
 * `floorMs` is a moment the SERVER recorded that the event cannot have happened
 * before — an online session's start as the server received it, or when the server
 * first served this learner the pack an offline lesson was played from (P131). It
 * only narrows the window, and a floor after now still yields now.
 *
 * The event is **clamped, never refused**: an outbox that waited longer than the
 * window is still real learning, and I4 forbids turning absence into loss. Its
 * review and its XP stand, on the oldest moment the bounds allow.
 *
 * Its local day is still `localDate(atMs, the event's own recorded offset)` — never
 * the device's current timezone (CLAUDE.md §5).
 */
export function boundClientTime(
  clientMs: number,
  clock: Clock,
  floorMs: number | null = null,
): BoundedClientTime {
  const nowMs = clock.now();
  if (!Number.isFinite(clientMs)) return { atMs: nowMs, clamped: 'invalid', offByMs: 0 };
  if (clientMs > nowMs) return { atMs: nowMs, clamped: 'ahead', offByMs: clientMs - nowMs };
  const windowMs = nowMs - MAX_CLIENT_LAG_MS;
  const floored = floorMs !== null && Number.isFinite(floorMs) && floorMs > windowMs;
  const lowestMs = floored ? Math.min(floorMs, nowMs) : windowMs;
  if (clientMs < lowestMs) {
    return { atMs: lowestMs, clamped: floored ? 'floor' : 'behind', offByMs: clientMs - lowestMs };
  }
  return { atMs: clientMs, clamped: 'none', offByMs: 0 };
}

/**
 * P131 (2): the earliest moment a lesson played offline from a pack can have started —
 * the floor `boundClientTime` takes for it. The pack had to be downloaded first, and
 * it could only carry a version that was already published, so the play cannot predate
 * either: the later of this learner's first download of the unit's pack and the
 * version's publication. Both are the server's own records, never the device's.
 *
 * With no recorded download — the pack reached the device some other way, such as
 * another account's download — nothing proves when it was played, so the floor is the
 * server's now: the lesson still counts in full (I4), on the day the server got it.
 */
export function offlinePlayFloor(
  pack: { readonly firstServedAtMs: number | null; readonly versionPublishedAtMs: number },
  clock: Clock,
): number {
  if (pack.firstServedAtMs === null) return clock.now();
  return Math.max(pack.firstServedAtMs, pack.versionPublishedAtMs);
}
