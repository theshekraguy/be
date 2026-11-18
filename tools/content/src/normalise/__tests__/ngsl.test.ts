import { describe, expect, it } from 'vitest';
import { normaliseNgslStats } from '../ngsl.js';

const HEADER = 'Lemma,SFI Rank,SFI,Adjusted Frequency per Million (U)';

describe('normaliseNgslStats', () => {
  it('keeps the first SFI rank, folds case, and sorts by lemma', () => {
    const text = `\uFEFF${HEADER}\r\nBeta,2,1,1\r\nAlpha,10,1,1\r\nalpha,3,1,1\r\n,4,1,1\r\ngamma,nope,1,1\r\nzero,0,1,1\r\nfoo-bar,4,1,1\r\nhuge,${'9'.repeat(20)},1,1\r\n`;
    const { rows, report } = normaliseNgslStats(text);
    expect(rows).toEqual([
      { lemma: 'alpha', sfiRank: 10 },
      { lemma: 'beta', sfiRank: 2 },
      { lemma: 'foo-bar', sfiRank: 4 },
    ]);
    expect(report).toEqual({
      in: 8,
      out: 3,
      rejected: 5,
      rejectReasons: { 'bad-rank': 3, duplicate: 1, 'empty-lemma': 1 },
    });
    expect(report.in).toBe(report.out + report.rejected);
  });

  it('throws when the header is missing or not the NGSL stats header', () => {
    expect(() => normaliseNgslStats('')).toThrow(/ngsl-stats: header row not found/);
    expect(() => normaliseNgslStats('Lemma,Other\nx,1\n')).toThrow(/header row not found/);
  });
});
