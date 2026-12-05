import { describe, expect, it } from 'vitest';
import { MAX_CLIENT_LAG_MS, boundClientTime } from '../clientTime.js';
import { localDate } from '../localDay.js';
import { fixedClock } from '../../clock.js';
import { C } from '../../constants.js';

const NOW = Date.parse('2026-12-05T10:00:00Z');
const clock = fixedClock(NOW);
const DAY_MS = 86_400_000;
const DHAKA = 360;

describe('boundClientTime — AQ30, P131', () => {
  it('derives the window from C.time.maxClientLagDays', () => {
    expect(MAX_CLIENT_LAG_MS).toBe(C.time.maxClientLagDays * DAY_MS);
    expect(C.time.maxClientLagDays).toBe(7);
  });

  it('keeps a client time inside the window exactly as sent', () => {
    for (const at of [NOW, NOW - 1, NOW - 3 * DAY_MS, NOW - MAX_CLIENT_LAG_MS]) {
      expect(boundClientTime(at, clock)).toEqual({ atMs: at, clamped: 'none', offByMs: 0 });
    }
  });

  it("caps a clock set forward at the server's now: tomorrow cannot be earned early", () => {
    const tomorrow = NOW + DAY_MS;
    const b = boundClientTime(tomorrow, clock);
    expect(b).toEqual({ atMs: NOW, clamped: 'ahead', offByMs: DAY_MS });
    expect(localDate(b.atMs, DHAKA)).toBe(localDate(NOW, DHAKA));
  });

  it('lifts a clock set back past the window to its oldest instant, never refusing it', () => {
    const tenDaysAgo = NOW - 10 * DAY_MS;
    const b = boundClientTime(tenDaysAgo, clock);
    expect(b.atMs).toBe(NOW - MAX_CLIENT_LAG_MS);
    expect(b.clamped).toBe('behind');
    expect(b.offByMs).toBe(-3 * DAY_MS);
    // The day it lands on is the window's first, in the event's own offset.
    expect(localDate(b.atMs, DHAKA)).toBe('2026-11-28');
  });

  it('lifts a time one millisecond past the window', () => {
    const b = boundClientTime(NOW - MAX_CLIENT_LAG_MS - 1, clock);
    expect(b).toEqual({ atMs: NOW - MAX_CLIENT_LAG_MS, clamped: 'behind', offByMs: -1 });
  });

  it("reads a time that is not a number as the server's now", () => {
    expect(boundClientTime(Number.NaN, clock)).toEqual({
      atMs: NOW,
      clamped: 'invalid',
      offByMs: 0,
    });
    expect(boundClientTime(Number.NEGATIVE_INFINITY, clock).atMs).toBe(NOW);
  });

  it('reads the clock it is given, not the wall clock', () => {
    const later = fixedClock(NOW + 30 * DAY_MS);
    expect(boundClientTime(NOW, later)).toMatchObject({ clamped: 'behind' });
    expect(boundClientTime(NOW, clock)).toMatchObject({ clamped: 'none' });
  });
});
