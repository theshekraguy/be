import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENT_METRICS,
  isAchievementMetric,
  newlyUnlocked,
  type AchievementSnapshot,
} from '../achievements.js';

const zero = Object.fromEntries(ACHIEVEMENT_METRICS.map((m) => [m, 0])) as AchievementSnapshot;
const defs = [
  { id: 'first-catch', metric: 'lessons_completed', threshold: 1 },
  { id: 'net-full', metric: 'lessons_completed', threshold: 10 },
  { id: 'flawless', metric: 'perfect_lessons', threshold: 1 },
  { id: 'typo', metric: 'not_a_metric', threshold: 1 },
];

describe('newlyUnlocked — 03 GM-10', () => {
  it('unlocks every definition whose threshold the snapshot meets', () => {
    expect(newlyUnlocked(defs, { ...zero, lessons_completed: 1 }, new Set())).toEqual([
      'first-catch',
    ]);
    expect(
      newlyUnlocked(defs, { ...zero, lessons_completed: 12, perfect_lessons: 1 }, new Set()),
    ).toEqual(['first-catch', 'net-full', 'flawless']);
  });

  it('never returns one already unlocked', () => {
    expect(
      newlyUnlocked(defs, { ...zero, lessons_completed: 12 }, new Set(['first-catch'])),
    ).toEqual(['net-full']);
  });

  it('keeps a definition with an unknown metric or a zero threshold locked', () => {
    expect(newlyUnlocked(defs, { ...zero, lessons_completed: 99 }, new Set())).not.toContain(
      'typo',
    );
    expect(
      newlyUnlocked([{ id: 'free', metric: 'lessons_completed', threshold: 0 }], zero, new Set()),
    ).toEqual([]);
    expect(isAchievementMetric('srs_reviews')).toBe(true);
    expect(isAchievementMetric('nope')).toBe(false);
  });

  it('is monotone: more activity never unlocks fewer (I4)', () => {
    fc.assert(
      fc.property(fc.nat(30), fc.nat(30), fc.nat(5), (a, b, p) => {
        const lo = newlyUnlocked(
          defs,
          { ...zero, lessons_completed: Math.min(a, b), perfect_lessons: p },
          new Set(),
        );
        const hi = newlyUnlocked(
          defs,
          { ...zero, lessons_completed: Math.max(a, b), perfect_lessons: p },
          new Set(),
        );
        for (const id of lo) expect(hi).toContain(id);
      }),
    );
  });
});
