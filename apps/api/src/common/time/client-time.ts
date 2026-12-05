import { Logger } from '@nestjs/common';
import { boundClientTime, type Clock } from '@boro/learning-engine';

const logger = new Logger('client-time');

/** Where a client time came in — the log's only label for it. */
export type ClientTimeSurface =
  'session.start' | 'session.complete' | 'review.grade' | 'mistake.retry' | 'quest.claim';

/**
 * The instant the server uses for a learner's event whose time the device sent —
 * `05 §16` AQ30, `24 §5` P131. The rule is the engine's `boundClientTime`: inside
 * `[max(now − C.time.maxClientLagDays, floor), now]`, clamped, never refused; the floor
 * is a server-recorded moment the event cannot precede (P131 (1), (2)). This is the one path
 * every such time takes, online and through `POST /v1/sync/batch` alike, because the
 * sync batch runs the same services.
 *
 * A clamp from behind or to a floor (or an unreadable time) is logged, so how often a clock is set
 * back, or an outbox waits past the window, is measured before anything stricter is
 * considered (AQ30's recommendation (3)). A phone a few seconds fast is routine and is
 * logged at debug only. Nothing here logs the learner or their content.
 */
export function clientInstant(
  iso: string,
  clock: Clock,
  surface: ClientTimeSurface,
  floorMs: number | null = null,
): number {
  const bounded = boundClientTime(Date.parse(iso), clock, floorMs);
  if (bounded.clamped !== 'none' && bounded.clamped !== 'ahead') {
    logger.warn(
      { event: 'sync.clock_clamped', surface, clamped: bounded.clamped, offByMs: bounded.offByMs },
      'client clock clamped',
    );
  } else if (bounded.clamped === 'ahead') {
    logger.debug(
      { event: 'sync.clock_clamped', surface, clamped: bounded.clamped, offByMs: bounded.offByMs },
      'client clock clamped',
    );
  }
  return bounded.atMs;
}

/** `clientInstant` as ISO 8601 UTC, for a column. */
export function clientInstantIso(
  iso: string,
  clock: Clock,
  surface: ClientTimeSurface,
  floorMs: number | null = null,
): string {
  return new Date(clientInstant(iso, clock, surface, floorMs)).toISOString();
}
