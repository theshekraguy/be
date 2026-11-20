import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import { achievementStatusText, displayOrder } from '../order';

describe('displayOrder', () => {
  it('puts the newest unlock first and keeps locked rows in server order', () => {
    const rows = [
      { id: 'a', unlockedAt: '2026-11-01T00:00:00.000Z' },
      { id: 'b', unlockedAt: null },
      { id: 'c', unlockedAt: '2026-11-18T00:00:00.000Z' },
      { id: 'd', unlockedAt: null },
      { id: 'e', unlockedAt: '2026-11-18T00:00:00.000Z' },
    ];
    expect(displayOrder(rows).map((row) => row.id)).toEqual(['c', 'e', 'a', 'b', 'd']);
  });

  it('keeps an all-locked list in server order', () => {
    const rows = [
      { id: 'a', unlockedAt: null },
      { id: 'b', unlockedAt: null },
    ];
    expect(displayOrder(rows).map((row) => row.id)).toEqual(['a', 'b']);
  });

  it('sorts an unparseable unlock after the dated ones', () => {
    const rows = [
      { id: 'bad', unlockedAt: 'nope' },
      { id: 'new', unlockedAt: '2026-11-18T00:00:00.000Z' },
      { id: 'lock', unlockedAt: null },
    ];
    expect(displayOrder(rows).map((row) => row.id)).toEqual(['new', 'bad', 'lock']);
  });

  it('does not reorder the caller’s array', () => {
    const rows = [
      { id: 'a', unlockedAt: null },
      { id: 'b', unlockedAt: '2026-11-18T00:00:00.000Z' },
    ];
    displayOrder(rows);
    expect(rows.map((row) => row.id)).toEqual(['a', 'b']);
  });
});

describe('achievementStatusText', () => {
  const bnDigits = createTranslator('bn', true);
  const bnLatin = createTranslator('bn', false);
  const en = createTranslator('en', false);

  it('says locked, or the date in the translator locale and numerals', () => {
    expect(achievementStatusText(null, bnDigits)).toBe('এখনো লক');
    expect(achievementStatusText('2026-11-11T18:30:00.000Z', bnDigits)).toBe('১১ নভেম্বর ২০২৬');
    expect(achievementStatusText('2026-11-11T18:30:00.000Z', bnLatin)).toBe('11 নভেম্বর 2026');
    expect(achievementStatusText(null, en)).toBe('Locked');
    expect(achievementStatusText('2026-11-11T18:30:00.000Z', en)).toBe('11 Nov 2026');
  });
});
