import { describe, expect, it } from 'vitest';
import { normaliseNgslDefs } from '../ngsl-defs.js';

describe('normaliseNgslDefs', () => {
  it('finds the header under a title row and counts bad rows', () => {
    const sheet = [
      'skip',
      ['New General Service List'],
      ['Word', 'Definitons'],
      ['Beta', 'second gloss'],
      ['alpha', 'first gloss'],
      [null, null],
      ['', ''],
      ['ghost', ''],
      ['', 'orphan gloss'],
      ['alpha', 'duplicate gloss'],
      [true, 'boolean word'],
      [false, 'boolean false'],
      [12, 'numeric word'],
      [new Date('2020-01-01T00:00:00Z'), 'dated'],
      'not-a-row',
    ];
    const { rows, report } = normaliseNgslDefs(sheet);
    expect(rows).toEqual([
      { lemma: '12', defSimpleEn: 'numeric word' },
      { lemma: 'alpha', defSimpleEn: 'first gloss' },
      { lemma: 'beta', defSimpleEn: 'second gloss' },
      { lemma: 'false', defSimpleEn: 'boolean false' },
      { lemma: 'true', defSimpleEn: 'boolean word' },
    ]);
    expect(report.in).toBe(report.out + report.rejected);
    expect(report.out).toBe(5);
    expect(report.rejectReasons).toEqual({
      duplicate: 1,
      'empty-definition': 1,
      'empty-lemma': 2,
      malformed: 1,
    });
  });

  it('throws when no header row exists', () => {
    expect(() => normaliseNgslDefs([['nope']])).toThrow(/ngsl-defs: header row not found/);
  });
});
