import type { Clock } from '../clock.js';

/**
 * The local-day problem — `07 §9.3`.
 *
 * A streak day is a LOCAL calendar day, but the engine only ever sees UTC instants.
 * The offset is captured PER EVENT from the device and stored on the event row, so a
 * past day is always recomputed from the offset that was in force when it happened.
 *
 * CLAUDE.md §5 states the rule as a prohibition: never use the device's *current*
 * timezone to compute a *past* day. Travelling, or changing the clock, would
 * otherwise mint or destroy streak days — and `11 §8.2` makes "a timezone change can
 * neither mint nor destroy a streak day" a required property test.
 */

/** `YYYY-MM-DD` in the learner's local calendar. */
export type LocalDate = string;

export function localDate(utcMs: number, tzOffsetMinutes: number): LocalDate {
  const shifted = new Date(utcMs + tzOffsetMinutes * 60_000);
  return shifted.toISOString().slice(0, 10);
}

export function localDateOf(clock: Clock, tzOffsetMinutes: number): LocalDate {
  return localDate(clock.now(), tzOffsetMinutes);
}

/**
 * Whole 24-hour days from `fromMs` to `nowMs`. A partial day does not count.
 *
 * The hearts grace (`02 §5.4`) is this many days, not local midnights: an account
 * created at 23:00 is still inside day 0 an hour later. A clock that sits at or
 * before `fromMs` is 0 — it must not mint a negative age.
 */
export function wholeDaysElapsed(fromMs: number, nowMs: number): number {
  if (!(nowMs > fromMs)) return 0;
  return Math.floor((nowMs - fromMs) / 86_400_000);
}

/** Whole days from `a` to `b`, both `YYYY-MM-DD`. Negative if `b` precedes `a`. */
export function daysBetween(a: LocalDate, b: LocalDate): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Midnight at the start of a local day, as a UTC instant. */
export function startOfLocalDayUtc(date: LocalDate, tzOffsetMinutes: number): number {
  return Date.parse(`${date}T00:00:00Z`) - tzOffsetMinutes * 60_000;
}

/**
 * `07 §9.3` anti-abuse: an offset that jumps more than ±6 h between two events less
 * than 2 h apart is implausible for real travel.
 *
 * It is LOGGED, not punished — it is usually genuine, and a learner who flies
 * Dhaka→London mid-streak must not lose the streak. Ring 2 decides what to do with
 * the flag; the engine only reports it.
 */
export interface OffsetJump {
  readonly implausible: boolean;
  readonly offsetDeltaMinutes: number;
  readonly elapsedMs: number;
}

export const OFFSET_JUMP_LIMIT_MINUTES = 360;
export const OFFSET_JUMP_WINDOW_MS = 2 * 60 * 60 * 1000;

export function checkOffsetJump(
  previous: { utcMs: number; tzOffsetMinutes: number },
  current: { utcMs: number; tzOffsetMinutes: number },
): OffsetJump {
  const offsetDeltaMinutes = current.tzOffsetMinutes - previous.tzOffsetMinutes;
  const elapsedMs = current.utcMs - previous.utcMs;
  return {
    implausible:
      Math.abs(offsetDeltaMinutes) > OFFSET_JUMP_LIMIT_MINUTES && elapsedMs < OFFSET_JUMP_WINDOW_MS,
    offsetDeltaMinutes,
    elapsedMs,
  };
}
