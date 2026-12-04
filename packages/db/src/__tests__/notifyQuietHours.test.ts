import { describe, expect, it } from 'vitest';
import { quietHoursFromRange, quietHoursToRange } from '../queries/notify.js';

/** P119 / DBQ15: `user_settings.quiet_hours` holds a wrapping window with its end past midnight. */
describe('quiet hours ↔ int4range', () => {
  it('stores a plain window as is and a wrapping one past midnight', () => {
    expect(quietHoursToRange({ startHour: 13, endHour: 15 })).toBe('[13,15)');
    expect(quietHoursToRange({ startHour: 23, endHour: 7 })).toBe('[23,31)');
    expect(quietHoursToRange({ startHour: 1, endHour: 0 })).toBe('[1,24)');
  });

  it('round-trips every non-empty window, with the end always after the start', () => {
    for (let s = 0; s < 24; s++) {
      for (let e = 0; e < 24; e++) {
        if (s === e) continue;
        const range = quietHoursToRange({ startHour: s, endHour: e });
        const [lo, hi] = range.slice(1, -1).split(',').map(Number) as [number, number];
        expect(hi).toBeGreaterThan(lo);
        expect(quietHoursFromRange(range)).toEqual({ startHour: s, endHour: e });
      }
    }
  });

  it('reads null, empty and unreadable ranges as none', () => {
    for (const r of [null, 'empty', '(1,2]', '[5,5)', '[30,40)', '[1,30)', 'garbage']) {
      expect(quietHoursFromRange(r), String(r)).toBeNull();
    }
  });
});
