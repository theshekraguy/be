import { describe, expect, it } from 'vitest';
import { learnerCopy } from '../copy';

describe('learnerCopy', () => {
  it('uses Bangla digits for the default locale', () => {
    expect(learnerCopy('lesson.xpEarned', { xp: 12 })).toBe('১২ XP পেলে');
    expect(learnerCopy('lesson.dailyGoal', { earned: 8, target: 20 })).toBe(
      'আজকের লক্ষ্য: ৮ / ২০ XP',
    );
  });
});
