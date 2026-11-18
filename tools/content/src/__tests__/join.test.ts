import { describe, expect, it } from 'vitest';
import { NGSL_CEFRJ_UNMATCHED_WARNING } from '../constants.js';
import { joinLexicon, type JoinInput } from '../join.js';
import type { CefrjRow, CmudictRow, NgslDefRow, NgslRow, NgslSuppRow } from '../schema.js';

function empty(): JoinInput {
  return { ngsl: [], ngslSupp: [], ngslDefs: [], cefrj: [], cmudict: [] };
}

describe('joinLexicon', () => {
  it('unions the three lists, joins lookups, and orders by rank then lemma', () => {
    const ngsl: NgslRow[] = [
      { lemma: 'a', sfiRank: 2 },
      { lemma: 'b', sfiRank: 2 },
      { lemma: 'c', sfiRank: 1 },
    ];
    const ngslSupp: NgslSuppRow[] = [{ lemma: 'd' }];
    const ngslDefs: NgslDefRow[] = [
      { lemma: 'b', defSimpleEn: 'bee' },
      { lemma: 'c', defSimpleEn: 'see' },
      { lemma: 'e', defSimpleEn: 'ee' },
      { lemma: 'zzzoom', defSimpleEn: 'not in the universe' },
    ];
    const cefrj: CefrjRow[] = [
      { lemma: 'b', pos: ['verb'], cefrjLevel: 'A2' },
      { lemma: 'c', pos: ['noun'], cefrjLevel: 'A1' },
      { lemma: 'e', pos: ['adjective'], cefrjLevel: 'B2' },
    ];
    const cmudict: CmudictRow[] = [
      { lemma: 'a', ipaUs: 'a', stressPattern: '1' },
      { lemma: 'c', ipaUs: 'k', stressPattern: '1' },
      { lemma: 'e', ipaUs: 'i', stressPattern: '1' },
      { lemma: 'yyyy', ipaUs: 'j', stressPattern: '1' },
    ];

    const { rows, report } = joinLexicon({ ngsl, ngslSupp, ngslDefs, cefrj, cmudict });
    expect(rows.map((row) => row.lemma)).toEqual(['c', 'a', 'b', 'd', 'e']);
    expect(rows.find((row) => row.lemma === 'c')).toMatchObject({
      pos: ['noun'],
      frequencyRank: 1,
      ngslRank: 1,
      cefrjLevel: 'A1',
      defSimpleEn: 'see',
      ipaUs: 'k',
      stressPattern: '1',
      syllabification: null,
    });
    expect(rows.find((row) => row.lemma === 'a')).toMatchObject({
      pos: [],
      ngslRank: 2,
      cefrjLevel: null,
      defSimpleEn: null,
      ipaUs: 'a',
    });
    expect(rows.find((row) => row.lemma === 'b')).toMatchObject({
      ipaUs: null,
      stressPattern: null,
      defSimpleEn: 'bee',
    });
    expect(rows.find((row) => row.lemma === 'd')).toMatchObject({
      ngslRank: null,
      frequencyRank: null,
      pos: [],
      defSimpleEn: null,
      ipaUs: null,
    });
    expect(rows.some((row) => row.lemma === 'zzzoom' || row.lemma === 'yyyy')).toBe(false);

    expect(report.total).toBe(5);
    expect(report.ngslToCefrj).toMatchObject({
      total: 3,
      unmatched: 1,
      rate: 0.333333,
      threshold: 0.15,
      samples: ['a'],
    });
    expect(report.warning).toBe(NGSL_CEFRJ_UNMATCHED_WARNING);
    expect(report.ngslWithoutPronunciation).toEqual({ count: 1, samples: ['b'] });
    expect(report.ngslWithoutDefinition).toEqual({ count: 1, samples: ['a'] });
    expect(report.matches.ngsl).toEqual({
      'ngsl-supp': 0,
      'ngsl-defs': 2,
      cefrj: 2,
      cmudict: 2,
    });
    expect(report.matches['ngsl-supp'].ngsl).toBe(0);
    expect(report.matches['ngsl-defs'].cefrj).toBe(3);
    expect(report.matches.cefrj.cmudict).toBe(2);
    expect(report.matches.cmudict['ngsl-defs']).toBe(2);

    const again = joinLexicon({ ngsl, ngslSupp, ngslDefs, cefrj, cmudict });
    expect(JSON.stringify(again)).toBe(JSON.stringify({ rows, report }));
  });

  it('applies the lowest CEFR-J level and does not let supplementary override the NGSL rank', () => {
    const { rows } = joinLexicon({
      ...empty(),
      ngsl: [{ lemma: 'may', sfiRank: 10 }],
      ngslSupp: [{ lemma: 'may' }],
      cefrj: [
        { lemma: 'may', pos: ['adverb'], cefrjLevel: 'B1' },
        { lemma: 'may', pos: ['preposition'], cefrjLevel: 'A1' },
        { lemma: 'may', pos: ['adverb'], cefrjLevel: 'A2' },
      ],
    });
    expect(rows).toEqual([
      {
        lemma: 'may',
        pos: ['adverb', 'preposition'],
        frequencyRank: 10,
        ngslRank: 10,
        cefrjLevel: 'A1',
        defSimpleEn: null,
        ipaUs: null,
        stressPattern: null,
        syllabification: null,
      },
    ]);
  });

  it('keeps the first NGSL row when a lemma is repeated', () => {
    const { rows } = joinLexicon({
      ...empty(),
      ngsl: [
        { lemma: 'a', sfiRank: 1 },
        { lemma: 'a', sfiRank: 9 },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.ngslRank).toBe(1);

    const tied = joinLexicon({
      ...empty(),
      ngsl: [
        { lemma: 'b', sfiRank: 2 },
        { lemma: 'a', sfiRank: 2 },
      ],
    });
    expect(tied.report.ngslToCefrj.samples).toEqual(['a', 'b']);
  });

  it('warns only when the unmatched rate is over 15%', () => {
    const under = joinLexicon({
      ...empty(),
      ngsl: numbered(20),
      cefrj: numbered(17).map((row) => ({
        lemma: row.lemma,
        pos: ['noun'],
        cefrjLevel: 'A1' as const,
      })),
    });
    expect(under.report.ngslToCefrj.unmatched).toBe(3);
    expect(under.report.ngslToCefrj.rate).toBe(0.15);
    expect(under.report.warning).toBeNull();

    const over = joinLexicon({
      ...empty(),
      ngsl: numbered(20),
      cefrj: numbered(16).map((row) => ({
        lemma: row.lemma,
        pos: ['noun'],
        cefrjLevel: 'A2' as const,
      })),
    });
    expect(over.report.ngslToCefrj.unmatched).toBe(4);
    expect(over.report.warning).toBe(NGSL_CEFRJ_UNMATCHED_WARNING);
  });

  it('samples the first 50 unmatched lemmas in rank order', () => {
    const { report } = joinLexicon({ ...empty(), ngsl: numbered(51) });
    expect(report.ngslToCefrj.samples).toHaveLength(50);
    expect(report.ngslToCefrj.samples[0]).toBe('w00');
    expect(report.ngslToCefrj.samples).not.toContain('w50');
    expect(report.ngslWithoutPronunciation.count).toBe(51);
    expect(report.ngslWithoutPronunciation.samples).toHaveLength(50);
    expect(report.warning).toBe(NGSL_CEFRJ_UNMATCHED_WARNING);
  });

  it('reports a zero rate when the main list is empty', () => {
    const { rows, report } = joinLexicon({
      ...empty(),
      cefrj: [{ lemma: 'gamma', pos: ['noun'], cefrjLevel: 'B1' }],
    });
    expect(rows.map((row) => row.lemma)).toEqual(['gamma']);
    expect(report.ngslToCefrj).toMatchObject({ total: 0, unmatched: 0, rate: 0, samples: [] });
    expect(report.warning).toBeNull();
  });
});

function numbered(count: number): NgslRow[] {
  return Array.from({ length: count }, (_, index) => ({
    lemma: `w${String(index).padStart(2, '0')}`,
    sfiRank: index + 1,
  }));
}
