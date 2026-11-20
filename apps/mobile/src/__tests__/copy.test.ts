import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import { learnerCopy, learnerDate } from '../copy';

const bnDigits = createTranslator('bn', true);
const bnLatin = createTranslator('bn', false);
const en = createTranslator('en', false);

describe('learnerCopy', () => {
  it('uses Bangla digits when the translator asks for them', () => {
    expect(learnerCopy(bnDigits, 'lesson.xpEarned', { xp: 12 })).toBe('১২ XP পেলে');
    expect(learnerCopy(bnDigits, 'lesson.dailyGoal', { earned: 8, target: 20 })).toBe(
      'আজকের লক্ষ্য: ৮ / ২০ XP',
    );
    expect(learnerCopy(bnDigits, 'lesson.replays', { n: 1, max: 3 })).toBe('১ / ৩ বার');
  });

  it('uses Latin digits in Bangla when numerals are off, and English when asked', () => {
    expect(learnerCopy(bnLatin, 'lesson.xpEarned', { xp: 12 })).toBe('12 XP পেলে');
    expect(learnerCopy(bnLatin, 'lesson.replays', { n: 1, max: 3 })).toBe('1 / 3 বার');
    expect(learnerCopy(en, 'lesson.xpEarned', { xp: 12 })).toBe('You earned 12 XP');
    expect(learnerCopy(en, 'lesson.dailyGoal', { earned: 8, target: 20 })).toBe(
      "Today's goal: 8 / 20 XP",
    );
  });
});

describe('learnerDate', () => {
  it('uses the Bangla calendar, with digits from the numeral setting', () => {
    expect(learnerDate(bnDigits, '2026-11-11T18:30:00.000Z')).toBe('১১ নভেম্বর ২০২৬');
    expect(learnerDate(bnLatin, '2026-11-11T18:30:00.000Z')).toBe('11 নভেম্বর 2026');
  });

  it('uses an English date when the translator is English', () => {
    expect(learnerDate(en, '2026-11-11T18:30:00.000Z')).toBe('11 Nov 2026');
  });
});

describe('no constant locale', () => {
  it('does not read DEFAULT_LOCALE', () => {
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../copy.ts'),
      'utf8',
    );
    expect(source).not.toContain('DEFAULT_LOCALE');
  });
});
