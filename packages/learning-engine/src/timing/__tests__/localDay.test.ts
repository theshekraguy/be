import { describe, expect, it } from 'vitest';
import {
  OFFSET_JUMP_LIMIT_MINUTES,
  OFFSET_JUMP_WINDOW_MS,
  addDays,
  checkOffsetJump,
  daysBetween,
  localDate,
  localDateOf,
  startOfLocalDayUtc,
  wholeDaysElapsed,
} from '../localDay.js';
import { fixedClock, systemClock } from '../../clock.js';

const DHAKA = 360;
const LA = -480;

describe('localDate — 07 §9.3', () => {
  it('shifts an instant into the learner’s local calendar day', () => {
    // 19:00 UTC is already the next day in Dhaka (+6) and still the same in LA (-8).
    expect(localDate(Date.parse('2026-11-10T19:00:00Z'), DHAKA)).toBe('2026-11-11');
    expect(localDate(Date.parse('2026-11-10T19:00:00Z'), LA)).toBe('2026-11-10');
    expect(localDate(Date.parse('2026-11-10T19:00:00Z'), 0)).toBe('2026-11-10');
  });

  it('handles a 45-minute offset (Kathmandu, +5:45)', () => {
    expect(localDate(Date.parse('2026-11-10T18:20:00Z'), 345)).toBe('2026-11-11');
    expect(localDate(Date.parse('2026-11-10T18:10:00Z'), 345)).toBe('2026-11-10');
  });

  it('reads the instant from an injected clock, never the wall clock', () => {
    // The whole point of CLAUDE.md §3.2: the engine takes time as a dependency.
    expect(localDateOf(fixedClock(Date.parse('2026-11-10T19:00:00Z')), DHAKA)).toBe('2026-11-11');
    expect(
      localDateOf(
        systemClock(() => Date.parse('2026-01-01T00:00:00Z')),
        0,
      ),
    ).toBe('2026-01-01');
  });
});

describe('daysBetween and addDays', () => {
  it('counts whole local days in both directions', () => {
    expect(daysBetween('2026-11-10', '2026-11-11')).toBe(1);
    expect(daysBetween('2026-11-11', '2026-11-10')).toBe(-1);
    expect(daysBetween('2026-11-10', '2026-11-10')).toBe(0);
  });

  it('crosses a month, a year and a leap day correctly', () => {
    expect(daysBetween('2026-01-31', '2026-02-01')).toBe(1);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('is unaffected by DST, because both are parsed as UTC midnight', () => {
    // A streak day must not gain or lose an hour because a zone shifted.
    expect(daysBetween('2026-03-28', '2026-03-29')).toBe(1);
    expect(daysBetween('2026-10-24', '2026-10-25')).toBe(1);
  });
});

describe('startOfLocalDayUtc', () => {
  it('returns the UTC instant at which a local day begins', () => {
    expect(new Date(startOfLocalDayUtc('2026-11-11', DHAKA)).toISOString()).toBe(
      '2026-11-10T18:00:00.000Z',
    );
    expect(new Date(startOfLocalDayUtc('2026-11-11', 0)).toISOString()).toBe(
      '2026-11-11T00:00:00.000Z',
    );
  });

  it('round-trips with localDate', () => {
    for (const tz of [DHAKA, LA, 0, 345]) {
      expect(localDate(startOfLocalDayUtc('2026-06-15', tz), tz)).toBe('2026-06-15');
    }
  });
});

describe('checkOffsetJump — 07 §9.3 anti-abuse', () => {
  const t = Date.parse('2026-11-10T12:00:00Z');

  it('flags an impossible jump: Dhaka to LA in ten minutes', () => {
    const j = checkOffsetJump(
      { utcMs: t, tzOffsetMinutes: DHAKA },
      { utcMs: t + 10 * 60_000, tzOffsetMinutes: LA },
    );
    expect(j.implausible).toBe(true);
    expect(j.offsetDeltaMinutes).toBe(LA - DHAKA);
  });

  it('accepts the same jump across a real flight', () => {
    // Dhaka to London mid-streak is genuine, and the learner must not lose the streak.
    const j = checkOffsetJump(
      { utcMs: t, tzOffsetMinutes: DHAKA },
      { utcMs: t + 12 * 3_600_000, tzOffsetMinutes: 0 },
    );
    expect(j.implausible).toBe(false);
  });

  it('accepts a DST-sized shift whenever it happens', () => {
    const j = checkOffsetJump(
      { utcMs: t, tzOffsetMinutes: 60 },
      { utcMs: t + 1000, tzOffsetMinutes: 0 },
    );
    expect(j.implausible).toBe(false);
  });

  it('treats the documented limits as the boundary', () => {
    const atLimit = checkOffsetJump(
      { utcMs: t, tzOffsetMinutes: 0 },
      { utcMs: t + 1000, tzOffsetMinutes: OFFSET_JUMP_LIMIT_MINUTES },
    );
    expect(atLimit.implausible).toBe(false);

    const justOver = checkOffsetJump(
      { utcMs: t, tzOffsetMinutes: 0 },
      { utcMs: t + 1000, tzOffsetMinutes: OFFSET_JUMP_LIMIT_MINUTES + 15 },
    );
    expect(justOver.implausible).toBe(true);

    const outsideWindow = checkOffsetJump(
      { utcMs: t, tzOffsetMinutes: 0 },
      { utcMs: t + OFFSET_JUMP_WINDOW_MS, tzOffsetMinutes: OFFSET_JUMP_LIMIT_MINUTES + 15 },
    );
    expect(outsideWindow.implausible).toBe(false);
  });

  it('reports the elapsed time so ring 2 can log rather than punish', () => {
    const j = checkOffsetJump(
      { utcMs: t, tzOffsetMinutes: 0 },
      { utcMs: t + 5000, tzOffsetMinutes: 0 },
    );
    expect(j.elapsedMs).toBe(5000);
  });
});

describe('wholeDaysElapsed — hearts grace day boundaries', () => {
  const T0 = Date.parse('2026-01-01T00:00:00.000Z');
  const DAY = 86_400_000;

  it('does not count a partial day, and counts the instant the next day completes', () => {
    expect(wholeDaysElapsed(T0, T0)).toBe(0);
    expect(wholeDaysElapsed(T0, T0 + DAY - 1)).toBe(0);
    expect(wholeDaysElapsed(T0, T0 + DAY)).toBe(1);
  });

  it('crosses the 3-day hearts grace on the exact boundary', () => {
    // `heartsEnabled` is `accountAgeDays >= 3`. One millisecond early is still day 2.
    expect(wholeDaysElapsed(T0, T0 + 3 * DAY - 1)).toBe(2);
    expect(wholeDaysElapsed(T0, T0 + 3 * DAY)).toBe(3);
    expect(wholeDaysElapsed(T0, T0 + 4 * DAY - 1)).toBe(3);
  });

  it('is 0 when the clock sits at or before the start', () => {
    expect(wholeDaysElapsed(T0, T0 - 1)).toBe(0);
    expect(wholeDaysElapsed(T0, T0 - DAY)).toBe(0);
  });
});
