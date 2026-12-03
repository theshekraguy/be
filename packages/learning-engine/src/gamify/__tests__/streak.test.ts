import { describe, expect, it } from 'vitest';
import { C } from '../../constants.js';
import {
  EMPTY_STREAK,
  applyRepair,
  liveStreakLength,
  atRisk,
  repairEligibility,
  resolveStreak,
  type StreakState,
} from '../streak.js';
import { addDays } from '../../timing/localDay.js';

const T0 = Date.parse('2026-06-15T12:00:00Z');
const DAY = '2026-06-15';

const streak = (over: Partial<StreakState> = {}): StreakState => ({
  ...EMPTY_STREAK,
  currentLength: 10,
  longestLength: 10,
  lastActiveDate: DAY,
  ...over,
});

describe('resolveStreak — 07 §9.3', () => {
  it('does nothing on a non-qualifying day', () => {
    const s = streak();
    expect(resolveStreak(s, addDays(DAY, 1), false, T0)).toBe(s);
  });

  it('is idempotent on the same local day, which is what makes replay safe', () => {
    const s = streak();
    expect(resolveStreak(s, DAY, true, T0)).toBe(s);
  });

  it('starts at 1 from nothing', () => {
    expect(resolveStreak(EMPTY_STREAK, DAY, true, T0).currentLength).toBe(1);
  });

  it('is neutral on a vacation day (Super, max 14/year)', () => {
    const s = streak();
    expect(resolveStreak(s, addDays(DAY, 5), true, T0, { onVacation: true })).toBe(s);
  });

  it('breaks after a two-day gap with no freeze, keeping what was earned (I4)', () => {
    const broken = resolveStreak(streak({ longestLength: 40 }), addDays(DAY, 3), true, T0);
    expect(broken.currentLength).toBe(1);
    expect(broken.longestLength).toBe(40);
    expect(broken.previousLengthForRepair).toBe(10);
    expect(broken.brokenAt).toBe(addDays(DAY, 3));
  });
});

describe('repair — 07 §9.3 / 03 GM-4', () => {
  it('is unavailable with no break', () => {
    expect(repairEligibility(streak(), DAY, T0)).toMatchObject({
      eligible: false,
      reason: 'no_break',
    });
  });

  it('is available inside the 48-hour window', () => {
    const broken = resolveStreak(streak(), addDays(DAY, 3), true, T0);
    expect(repairEligibility(broken, addDays(DAY, 3), T0 + 1000).eligible).toBe(true);
  });

  it('closes after the window', () => {
    const broken = resolveStreak(streak(), addDays(DAY, 3), true, T0);
    const after = T0 + (C.streak.repairWindowHours + 1) * 3_600_000;
    expect(repairEligibility(broken, addDays(DAY, 3), after)).toMatchObject({
      eligible: false,
      reason: 'window_closed',
    });
  });

  it('is free once per rolling 30 days, then costs pearls — never money', () => {
    const broken = resolveStreak(streak(), addDays(DAY, 3), true, T0);
    expect(repairEligibility(broken, addDays(DAY, 3), T0).costPearls).toBe(0);

    const usedRecently = { ...broken, lastFreeRepairDate: addDays(DAY, -5) };
    expect(repairEligibility(usedRecently, addDays(DAY, 3), T0).costPearls).toBe(
      C.streak.repairCostPearls,
    );

    const longAgo = { ...broken, lastFreeRepairDate: addDays(DAY, -40) };
    expect(repairEligibility(longAgo, addDays(DAY, 3), T0).costPearls).toBe(0);
  });

  it('restores the previous length plus one', () => {
    const broken = resolveStreak(streak({ currentLength: 42 }), addDays(DAY, 3), true, T0);
    const repaired = applyRepair(broken, addDays(DAY, 3), true);
    expect(repaired.currentLength).toBe(43);
    expect(repaired.previousLengthForRepair).toBeNull();
    expect(repaired.lastFreeRepairDate).toBe(addDays(DAY, 3));
  });

  it('does not consume the free repair when pearls were paid', () => {
    const broken = resolveStreak(streak(), addDays(DAY, 3), true, T0);
    expect(applyRepair(broken, addDays(DAY, 3), false).lastFreeRepairDate).toBeNull();
  });

  it('raises longestLength if the restored streak exceeds it', () => {
    const broken = {
      ...streak({ currentLength: 1, longestLength: 5 }),
      previousLengthForRepair: 20,
      repairAvailableUntilMs: T0 + 1,
    };
    expect(applyRepair(broken, DAY, true).longestLength).toBe(21);
  });
});

describe('atRisk — the 20:30 local push (07 §14)', () => {
  it('is false with no streak to lose', () => {
    expect(atRisk(EMPTY_STREAK, DAY, 22)).toBe(false);
  });

  it('is false once today is already counted', () => {
    expect(atRisk(streak(), DAY, 22)).toBe(false);
  });

  it('turns true at the configured hour', () => {
    const pending = streak({ lastActiveDate: addDays(DAY, -1) });
    expect(atRisk(pending, DAY, 19)).toBe(false);
    expect(atRisk(pending, DAY, C.streak.atRiskHourLocal)).toBe(true);
    expect(atRisk(pending, DAY, 23)).toBe(true);
  });
});

describe('liveStreakLength — P55', () => {
  it('shows the stored length when active today or yesterday', () => {
    expect(liveStreakLength(streak(), DAY)).toBe(10);
    expect(liveStreakLength(streak(), addDays(DAY, 1))).toBe(10);
  });

  it('shows it after one missed day only while a freeze will cover it', () => {
    expect(liveStreakLength(streak({ freezesHeld: 1 }), addDays(DAY, 2))).toBe(10);
    expect(liveStreakLength(streak({ freezesHeld: 0 }), addDays(DAY, 2))).toBe(0);
  });

  it('shows 0 after a longer absence or before any activity, and never touches longest', () => {
    const s = streak();
    expect(liveStreakLength(s, addDays(DAY, 5))).toBe(0);
    expect(s.longestLength).toBe(10);
    expect(liveStreakLength({ ...s, lastActiveDate: null }, DAY)).toBe(0);
  });
});

describe('freeze earning — 03 GM-3, 07 §15 GQ26', () => {
  const walk = (from: StreakState, days: number): StreakState => {
    let s = from;
    let day = s.lastActiveDate ?? DAY;
    for (let i = 0; i < days; i++) {
      day = addDays(day, 1);
      s = resolveStreak(s, day, true, T0);
    }
    return s;
  };

  it('earns one on the 10th day, not on the 9th or the 11th', () => {
    const nine = streak({ currentLength: 8, longestLength: 8 });
    expect(walk(nine, 1).freezesHeld).toBe(0);
    expect(walk(nine, 2).freezesHeld).toBe(1);
    expect(walk(nine, 3).freezesHeld).toBe(1);
  });

  it(`holds at most ${C.streak.freezeMaxHeld}`, () => {
    expect(walk(EMPTY_STREAK, 50).freezesHeld).toBe(C.streak.freezeMaxHeld);
  });

  it('does not earn twice for the same day replayed', () => {
    const s = walk(streak({ currentLength: 9, longestLength: 9 }), 1);
    expect(resolveStreak(s, s.lastActiveDate ?? DAY, true, T0).freezesHeld).toBe(1);
  });

  it('spends the freeze first, so a learner at the cap still gains one on a 10th day', () => {
    const atCap = streak({ currentLength: 19, longestLength: 19, freezesHeld: 2 });
    const after = resolveStreak(atCap, addDays(DAY, 2), true, T0);
    expect(after.frozeYesterday).toBe(true);
    expect(after.currentLength).toBe(20);
    expect(after.freezesHeld).toBe(2);
  });

  it('earns when a repair restores the streak to a 10th day', () => {
    const broken = resolveStreak(streak({ currentLength: 9 }), addDays(DAY, 5), true, T0);
    expect(applyRepair(broken, addDays(DAY, 5), true).freezesHeld).toBe(1);
    const other = resolveStreak(streak({ currentLength: 12 }), addDays(DAY, 5), true, T0);
    expect(applyRepair(other, addDays(DAY, 5), true).freezesHeld).toBe(0);
  });
});
