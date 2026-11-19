import { describe, expect, it } from 'vitest';
import { learnerCopy, learnerDate } from '../copy';

describe('learnerCopy', () => {
  it('uses Bangla digits for the default locale', () => {
    expect(learnerCopy('lesson.xpEarned', { xp: 12 })).toBe('১২ XP পেলে');
    expect(learnerCopy('lesson.dailyGoal', { earned: 8, target: 20 })).toBe(
      'আজকের লক্ষ্য: ৮ / ২০ XP',
    );
    expect(learnerCopy('lesson.replays', { n: 1, max: 3 })).toBe('১ / ৩ বার');
  });
});

describe('learnerDate', () => {
  it('uses the Bangla calendar and Bangla digits', () => {
    expect(learnerDate('2026-11-11T18:30:00.000Z')).toBe('১১ নভেম্বর ২০২৬');
  });
});
