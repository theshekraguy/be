import { describe, expect, it } from 'vitest';
import { normaliseCmudict } from '../cmudict.js';

describe('normaliseCmudict', () => {
  it('keeps the first pronunciation and counts variants, comments, and bad keys', () => {
    const lines = [
      '# comment',
      ';;; header',
      '',
      'alpha AH0 L F AH0',
      'alpha(2) AE1 L F AH0',
      'a1 B AH0',
      '!!! B AH0',
      'beta',
      "'zz IH0",
      'q.q. K AH0',
      'q-q K AH0',
      'DELTA D EH1 L T AH0',
      'delta D EH1',
      'gamma G AH1 # note',
    ];
    const { rows, report } = normaliseCmudict(`\uFEFF${lines.join('\r\n')}\r\n`);
    expect(rows).toEqual([
      { lemma: "'zz", ipaUs: '\u026A', stressPattern: '0' },
      { lemma: 'alpha', ipaUs: '\u0259lf\u0259', stressPattern: '00' },
      { lemma: 'delta', ipaUs: '\u02C8d\u025Blt\u0259', stressPattern: '10' },
      { lemma: 'gamma', ipaUs: '\u0261\u028C', stressPattern: '1' },
      { lemma: 'q-q', ipaUs: 'k\u0259', stressPattern: '0' },
      { lemma: 'q.q.', ipaUs: 'k\u0259', stressPattern: '0' },
    ]);
    expect(report.in).toBe(report.out + report.rejected);
    expect(report.out).toBe(6);
    expect(report.rejectReasons).toEqual({
      'alternate-pronunciation': 1,
      duplicate: 1,
      'invalid-key': 2,
      malformed: 1,
    });
  });

  it('accepts an empty file', () => {
    expect(normaliseCmudict('').report).toEqual({
      in: 0,
      out: 0,
      rejected: 0,
      rejectReasons: {},
    });
  });
});
