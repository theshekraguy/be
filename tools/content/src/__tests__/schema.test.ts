import { describe, expect, it } from 'vitest';
import { canonicalLexiconRow, lexiconRowSchema } from '../schema.js';

describe('lexiconRowSchema', () => {
  it('parses a row and serialises fields in the 21 §4 order', () => {
    const row = canonicalLexiconRow(
      lexiconRowSchema.parse({
        syllabification: null,
        stressPattern: '01',
        ipaUs: 'b\u028C',
        defSimpleEn: 'a made up gloss',
        cefrjLevel: 'A1',
        ngslRank: 4,
        frequencyRank: 4,
        pos: ['noun'],
        lemma: 'zorblax',
      }),
    );
    expect(Object.keys(row)).toEqual([
      'lemma',
      'pos',
      'frequencyRank',
      'ngslRank',
      'cefrjLevel',
      'defSimpleEn',
      'ipaUs',
      'stressPattern',
      'syllabification',
    ]);
    expect(row.ipaUs).toBe('b\u028C');
    expect(row.syllabification).toBeNull();
  });

  it('rejects a row that is not the contract', () => {
    expect(() => lexiconRowSchema.parse({ lemma: 'x' })).toThrow();
    expect(() =>
      lexiconRowSchema.parse({
        lemma: 'x',
        pos: [],
        frequencyRank: 1.5,
        ngslRank: 1,
        cefrjLevel: 'C1',
        defSimpleEn: null,
        ipaUs: null,
        stressPattern: null,
        syllabification: null,
      }),
    ).toThrow();
  });
});
