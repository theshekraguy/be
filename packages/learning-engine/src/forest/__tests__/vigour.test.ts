import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addDays, type LocalDate } from '../../timing/localDay.js';
import { VIGOUR_FLOOR, VIGOUR_FULL, vigourFromHistory, type VigourHistory } from '../wilt.js';

/** `07 §13.3` replayed over a learner's days — the wilt job's rule (`24 §5` P92). */

const TODAY: LocalDate = '2026-12-31';
const FROM = addDays(TODAY, -59);

/** `pattern[i]` is the day `pattern.length - 1 - i` days before today: A active, F frozen, . missed. */
function history(pattern: string, lastActiveBefore: LocalDate | null = null): VigourHistory {
  const active = new Set<LocalDate>();
  const suspended = new Set<LocalDate>();
  [...pattern].forEach((c, i) => {
    const day = addDays(TODAY, i - (pattern.length - 1));
    if (c === 'A') active.add(day);
    if (c === 'F') suspended.add(day);
  });
  return {
    today: TODAY,
    from: FROM,
    lastActiveBefore,
    activeDays: active,
    suspendedDays: suspended,
  };
}

describe('vigourFromHistory — 07 §13.3', () => {
  it('is full for a learner active every day', () => {
    expect(vigourFromHistory(history('AAAAAAAAAA'))).toBe(VIGOUR_FULL);
  });

  it('follows the wilt table while the learner is away; today does not count until active', () => {
    // Active, then 1, 3, 7, 14 and 15 complete missed days. The last `.` is today.
    expect(vigourFromHistory(history('AA.'))).toBe(VIGOUR_FULL);
    expect(vigourFromHistory(history('A..'))).toBe(95);
    expect(vigourFromHistory(history('A....'))).toBe(80);
    expect(vigourFromHistory(history(`A${'.'.repeat(8)}`))).toBe(60);
    expect(vigourFromHistory(history(`A${'.'.repeat(15)}`))).toBe(45);
    expect(vigourFromHistory(history(`A${'.'.repeat(16)}`))).toBe(VIGOUR_FLOOR);
  });

  it('is back to full the day a learner returns from a one-day gap (03 §7.6)', () => {
    expect(vigourFromHistory(history('A.A'))).toBe(VIGOUR_FULL);
  });

  it('recovers 10 points per active day after a long absence', () => {
    const away = `A${'.'.repeat(20)}`;
    expect(vigourFromHistory(history(`${away}A`))).toBe(50);
    expect(vigourFromHistory(history(`${away}AAA`))).toBe(70);
    expect(vigourFromHistory(history(`${away}AAAAAA`))).toBe(VIGOUR_FULL);
  });

  it('keeps a recovering tree where it was when it misses one more day', () => {
    // 40 → 50 → 60, then a missed day (95 is above 60), then today's lesson.
    expect(vigourFromHistory(history(`A${'.'.repeat(20)}AA.A`))).toBe(70);
  });

  it('does not wilt on a day a streak freeze covered', () => {
    expect(vigourFromHistory(history('AF.'))).toBe(VIGOUR_FULL);
    expect(vigourFromHistory(history('AF..'))).toBe(95);
  });

  it('counts the days before the window from the last active day before it', () => {
    // Last active 70 days ago, nothing since: floored, even with no day in the window.
    expect(vigourFromHistory(history('.', addDays(TODAY, -70)))).toBe(VIGOUR_FLOOR);
    // Back today after two months away: one active day of recovery, not full.
    expect(vigourFromHistory(history('A', addDays(TODAY, -70)))).toBe(50);
  });

  it('does not wilt a learner who has never been active', () => {
    expect(vigourFromHistory(history('....'))).toBe(VIGOUR_FULL);
  });
});

/** A random 60-day pattern of active, frozen and missed days, and an earlier active day. */
const arbHistory = fc
  .record({
    days: fc.array(fc.constantFrom('A', 'F', '.'), { minLength: 60, maxLength: 60 }),
    before: fc.option(fc.integer({ min: 61, max: 400 }), { nil: null }),
  })
  .map(({ days, before }) =>
    history(days.join(''), before === null ? null : addDays(TODAY, -before)),
  );

describe('vigourFromHistory — properties (I4)', () => {
  it('stays in [floor, 100] on a 5-point step — inside the trees_vigour_check', () => {
    fc.assert(
      fc.property(arbHistory, (h) => {
        const v = vigourFromHistory(h);
        expect(v).toBeGreaterThanOrEqual(VIGOUR_FLOOR);
        expect(v).toBeLessThanOrEqual(VIGOUR_FULL);
        expect(v % 5).toBe(0);
      }),
    );
  });

  it('never ends lower for turning a missed day into an active or frozen one', () => {
    fc.assert(
      fc.property(arbHistory, fc.integer({ min: 0, max: 58 }), fc.boolean(), (h, back, freeze) => {
        const day = addDays(TODAY, -1 - back);
        if (h.activeDays.has(day) || h.suspendedDays.has(day)) return;
        const better: VigourHistory = freeze
          ? { ...h, suspendedDays: new Set([...h.suspendedDays, day]) }
          : { ...h, activeDays: new Set([...h.activeDays, day]) };
        expect(vigourFromHistory(better)).toBeGreaterThanOrEqual(vigourFromHistory(h));
      }),
    );
  });

  it('is full after six active days in a row, whatever came before', () => {
    fc.assert(
      fc.property(arbHistory, (h) => {
        const active = new Set(h.activeDays);
        for (let i = 0; i < 6; i += 1) active.add(addDays(TODAY, -i));
        expect(vigourFromHistory({ ...h, activeDays: active })).toBe(VIGOUR_FULL);
      }),
    );
  });
});
