import { describe, expect, it } from 'vitest';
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
  it('says locked, or the Bangla date', () => {
    expect(achievementStatusText(null)).toBe('এখনো লক');
    expect(achievementStatusText('2026-11-11T18:30:00.000Z')).toBe('১১ নভেম্বর ২০২৬');
  });
});
