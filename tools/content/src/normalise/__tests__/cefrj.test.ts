import { describe, expect, it } from 'vitest';
import { levelRank, mergeCefrjEntries, normaliseCefrj } from '../cefrj.js';
import type { CefrjLevel } from '../../schema.js';

const HEADER = 'headword,pos,CEFR,CoreInventory 1,CoreInventory 2,Threshold';

describe('normaliseCefrj', () => {
  it('splits variants, merges the lowest level, and unions POS in first-seen order', () => {
    const text = [
      HEADER,
      'b.m./B.M./bm/BM,adverb,A2,,,',
      'bm,verb,A1,,,',
      'glorp/glorph,noun,B1,,,',
      'nope,noun,C1,,,',
      ',noun,A1,,,',
      'ghost,,A1,,,',
      'zorblax,noun,B2,,,',
      'zorblax,noun,A1,,,',
      'zorblax,verb,A2,,,',
    ].join('\n');
    const { rows, report } = normaliseCefrj(text);
    expect(rows).toEqual([
      { lemma: 'b.m.', pos: ['adverb'], cefrjLevel: 'A2' },
      { lemma: 'bm', pos: ['adverb', 'verb'], cefrjLevel: 'A1' },
      { lemma: 'glorp', pos: ['noun'], cefrjLevel: 'B1' },
      { lemma: 'glorph', pos: ['noun'], cefrjLevel: 'B1' },
      { lemma: 'zorblax', pos: ['noun', 'verb'], cefrjLevel: 'A1' },
    ]);
    expect(report.in).toBe(9);
    expect(report.out).toBe(5);
    expect(report.rejected).toBe(3);
    expect(report.rejectReasons).toEqual({
      'empty-lemma': 1,
      'empty-pos': 1,
      'unknown-level': 1,
    });
  });

  it('throws when the header is missing a required column', () => {
    expect(() => normaliseCefrj('')).toThrow(/cefrj: header row not found/);
    expect(() => normaliseCefrj('headword,pos\nx,noun\n')).toThrow(/header row not found/);
  });

  it('returns null for an empty merge and rejects a level outside the map', () => {
    expect(mergeCefrjEntries([])).toBeNull();
    expect(() => levelRank('C1' as CefrjLevel)).toThrow(/unknown CEFR-J level/);
    expect(levelRank('A1')).toBeLessThan(levelRank('B2'));
  });
});
