import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import { DUE_DAY_MS, DUE_HOUR_MS, DUE_MINUTE_MS, nextReviewLabel } from '../due';

const bnDigits = createTranslator('bn', true);
const bnLatin = createTranslator('bn', false);
const enDigits = createTranslator('en', true);
const enLatin = createTranslator('en', false);

const NOW = Date.parse('2026-11-20T09:00:00.000Z');

function dueIn(ms: number): string {
  return new Date(NOW + ms).toISOString();
}

describe('nextReviewLabel', () => {
  it('uses minutes under an hour, rounded up, at least 1, in both languages and numeral settings', () => {
    expect(nextReviewLabel(dueIn(1), NOW, bnLatin)).toBe('1 মিনিট পরে');
    expect(nextReviewLabel(dueIn(1), NOW, bnDigits)).toBe('১ মিনিট পরে');
    expect(nextReviewLabel(dueIn(1), NOW, enLatin)).toBe('in 1 min');
    expect(nextReviewLabel(dueIn(1), NOW, enDigits)).toBe('in 1 min');

    expect(nextReviewLabel(dueIn(0), NOW, bnLatin)).toBe('1 মিনিট পরে');
    expect(nextReviewLabel(dueIn(-DUE_MINUTE_MS), NOW, enLatin)).toBe('in 1 min');

    expect(nextReviewLabel(dueIn(DUE_MINUTE_MS), NOW, bnLatin)).toBe('1 মিনিট পরে');
    expect(nextReviewLabel(dueIn(DUE_MINUTE_MS + 1), NOW, bnDigits)).toBe('২ মিনিট পরে');
    expect(nextReviewLabel(dueIn(DUE_MINUTE_MS + 1), NOW, enLatin)).toBe('in 2 min');

    expect(nextReviewLabel(dueIn(DUE_HOUR_MS - 1), NOW, bnLatin)).toBe('60 মিনিট পরে');
    expect(nextReviewLabel(dueIn(DUE_HOUR_MS - 1), NOW, bnDigits)).toBe('৬০ মিনিট পরে');
    expect(nextReviewLabel(dueIn(DUE_HOUR_MS - 1), NOW, enLatin)).toBe('in 60 min');
  });

  it('uses hours from one hour up to, but not including, a day', () => {
    expect(nextReviewLabel(dueIn(DUE_HOUR_MS), NOW, bnLatin)).toBe('1 ঘণ্টা পরে');
    expect(nextReviewLabel(dueIn(DUE_HOUR_MS), NOW, bnDigits)).toBe('১ ঘণ্টা পরে');
    expect(nextReviewLabel(dueIn(DUE_HOUR_MS), NOW, enLatin)).toBe('in 1 h');
    expect(nextReviewLabel(dueIn(DUE_HOUR_MS), NOW, enDigits)).toBe('in 1 h');

    expect(nextReviewLabel(dueIn(DUE_HOUR_MS + 1), NOW, bnLatin)).toBe('2 ঘণ্টা পরে');
    expect(nextReviewLabel(dueIn(DUE_HOUR_MS + 1), NOW, enLatin)).toBe('in 2 h');

    expect(nextReviewLabel(dueIn(DUE_DAY_MS - 1), NOW, bnLatin)).toBe('24 ঘণ্টা পরে');
    expect(nextReviewLabel(dueIn(DUE_DAY_MS - 1), NOW, bnDigits)).toBe('২৪ ঘণ্টা পরে');
    expect(nextReviewLabel(dueIn(DUE_DAY_MS - 1), NOW, enLatin)).toBe('in 24 h');
  });

  it('uses days from one day upward', () => {
    expect(nextReviewLabel(dueIn(DUE_DAY_MS), NOW, bnLatin)).toBe('1 দিন পরে');
    expect(nextReviewLabel(dueIn(DUE_DAY_MS), NOW, bnDigits)).toBe('১ দিন পরে');
    expect(nextReviewLabel(dueIn(DUE_DAY_MS), NOW, enLatin)).toBe('in 1 day');
    expect(nextReviewLabel(dueIn(DUE_DAY_MS), NOW, enDigits)).toBe('in 1 day');

    expect(nextReviewLabel(dueIn(DUE_DAY_MS + 1), NOW, bnLatin)).toBe('2 দিন পরে');
    expect(nextReviewLabel(dueIn(DUE_DAY_MS + 1), NOW, bnDigits)).toBe('২ দিন পরে');
    expect(nextReviewLabel(dueIn(DUE_DAY_MS + 1), NOW, enLatin)).toBe('in 2 days');
  });

  it('omits an unparseable due, and the lesson screen uses this helper', () => {
    expect(nextReviewLabel('not-a-time', NOW, bnLatin)).toBeNull();
    expect(nextReviewLabel(dueIn(DUE_MINUTE_MS), Number.NaN, enLatin)).toBeNull();
    const screen = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../../../app/lesson/[id].tsx'),
      'utf8',
    );
    expect(screen).toContain('nextReviewLabel(');
    expect(screen).not.toContain('toLocaleString');
  });
});
