import { describe, expect, it } from 'vitest';
import { normaliseNgslSupp } from '../ngsl-supp.js';

describe('normaliseNgslSupp', () => {
  it('uses column 0 as the lemma and ignores inflected forms', () => {
    const text =
      '\uFEFFQonday,Qondays\r\nqonday,extra\r\ntwo,twos,second\r\n,orphan\r\nFoo-bar\r\n';
    const { rows, report } = normaliseNgslSupp(text);
    expect(rows.map((row) => row.lemma)).toEqual(['foo-bar', 'qonday', 'two']);
    expect(rows.some((row) => row.lemma === 'qondays')).toBe(false);
    expect(report).toEqual({
      in: 5,
      out: 3,
      rejected: 2,
      rejectReasons: { duplicate: 1, 'empty-lemma': 1 },
    });
  });

  it('accepts an empty file', () => {
    expect(normaliseNgslSupp('')).toEqual({
      rows: [],
      report: { in: 0, out: 0, rejected: 0, rejectReasons: {} },
    });
  });
});
