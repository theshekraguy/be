import { describe, expect, it } from 'vitest';
import { advanceToast, achievementTextKey, mapUnlocks, toastQueue } from '../unlocks';

const catalogue = [
  { id: '1', key: 'first-catch', category: 'learning' as const, tier: 'bronze' as const },
  { id: '2', key: 'no-such-badge', category: 'streak' as const, tier: 'silver' as const },
  { id: '3', key: 'streak-7', category: 'streak' as const, tier: 'bronze' as const },
];

describe('achievementTextKey', () => {
  it('resolves a known slug and refuses an unknown one', () => {
    expect(achievementTextKey('first-catch', 'title')).toBe('achievement.first-catch.title');
    expect(achievementTextKey('first-catch', 'desc')).toBe('achievement.first-catch.desc');
    expect(achievementTextKey('no-such-badge', 'title')).toBeNull();
  });
});

describe('mapUnlocks', () => {
  it('maps ids to titles in server order and skips what it cannot name', () => {
    expect(mapUnlocks(['missing', '2', '3', '1', '1'], catalogue)).toEqual([
      {
        id: '3',
        key: 'streak-7',
        category: 'streak',
        tier: 'bronze',
        titleKey: 'achievement.streak-7.title',
      },
      {
        id: '1',
        key: 'first-catch',
        category: 'learning',
        tier: 'bronze',
        titleKey: 'achievement.first-catch.title',
      },
    ]);
  });

  it('is empty when nothing was unlocked', () => {
    expect(mapUnlocks([], catalogue)).toEqual([]);
  });
});

describe('toastQueue', () => {
  it('shows one item and then the next, and stays empty at the end', () => {
    expect(toastQueue([])).toEqual({ current: null, rest: [] });
    const started = toastQueue(['a', 'b']);
    expect(started).toEqual({ current: 'a', rest: ['b'] });
    const next = advanceToast(started);
    expect(next).toEqual({ current: 'b', rest: [] });
    expect(advanceToast(next)).toEqual({ current: null, rest: [] });
    expect(advanceToast(toastQueue([]))).toEqual({ current: null, rest: [] });
  });
});
