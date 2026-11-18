import { describe, expect, it } from 'vitest';
import { C } from '../../constants.js';
import { normalizeEn, tokenizeEn } from '../normalise.js';
import { levenshtein, similarity } from '../levenshtein.js';
import { EN_FUZZY_THRESHOLD, exactMatch, fuzzyMatch } from '../fuzzy.js';

describe('normalizeEn — 07 §3.1', () => {
  it('strips what a learner should not be marked wrong for', () => {
    expect(normalizeEn('  The  Bazaar.  ')).toBe('the bazaar');
    expect(normalizeEn('Hello, world!')).toBe('hello world');
  });

  it('straightens smart quotes, which phone keyboards produce by default', () => {
    expect(normalizeEn('don’t')).toBe("don't");
    expect(normalizeEn('“quoted”')).toBe('quoted');
  });

  it('normalises dashes', () => {
    expect(normalizeEn('well–known')).toBe('well-known');
    expect(normalizeEn('well—known')).toBe('well-known');
  });

  it('keeps the apostrophe, because dont and don’t differ for real', () => {
    // Stripping it would silently accept a spelling error as exact; leaving it means
    // fuzzy matching catches it as a typo instead, which is the honest outcome.
    expect(normalizeEn("don't")).not.toBe(normalizeEn('dont'));
  });

  it('is idempotent and applies NFKC', () => {
    const once = normalizeEn('Café’s  menu.');
    expect(normalizeEn(once)).toBe(once);
    expect(normalizeEn('Ｈｅｌｌｏ')).toBe('hello');
  });

  it('tokenises for sequence comparison', () => {
    expect(tokenizeEn('I went to the bazaar.')).toEqual(['i', 'went', 'to', 'the', 'bazaar']);
    expect(tokenizeEn('   ')).toEqual([]);
  });
});

describe('levenshtein', () => {
  it('is zero for identical strings and the length for an empty one', () => {
    expect(levenshtein('abc', 'abc')).toBe(0);
    expect(levenshtein('', 'abc')).toBe(3);
    expect(levenshtein('abc', '')).toBe(3);
  });

  it('counts a substitution, an insertion and a deletion as one each', () => {
    expect(levenshtein('cat', 'cut')).toBe(1);
    expect(levenshtein('cat', 'cats')).toBe(1);
    expect(levenshtein('cats', 'cat')).toBe(1);
  });

  it('is symmetric', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(levenshtein('sitting', 'kitten'));
    expect(levenshtein('kitten', 'sitting')).toBe(3);
  });

  it('counts by code point, not UTF-16 unit', () => {
    // A Bangla conjunct or an emoji is one character to a learner and two units to
    // charCodeAt. Counting units would double-penalise non-Latin text.
    expect(levenshtein('\u{1F600}', '')).toBe(1);
    expect(levenshtein('\u{1F600}\u{1F601}', '\u{1F600}')).toBe(1);
  });

  it('reports similarity in [0, 1], with 1 for two empty strings', () => {
    expect(similarity('abc', 'abc')).toBe(1);
    expect(similarity('', '')).toBe(1);
    expect(similarity('abcd', 'abce')).toBeCloseTo(0.75, 5);
  });
});

describe('fuzzyMatch — 07 §3.3', () => {
  it('reports exact before fuzzy', () => {
    expect(fuzzyMatch('bazaar', ['bazaar']).kind).toBe('exact');
    expect(fuzzyMatch('  Bazaar. ', ['bazaar']).kind).toBe('exact');
  });

  it('accepts a typo above the threshold and names the target', () => {
    const r = fuzzyMatch('restaurent', ['restaurant']);
    expect(r.ok).toBe(true);
    expect(r.kind).toBe('typo');
    expect(r.corrected).toBe('restaurant');
    expect(r.similarity).toBeGreaterThanOrEqual(EN_FUZZY_THRESHOLD);
  });

  it('rejects below the threshold and still reports the best score', () => {
    const r = fuzzyMatch('elephant', ['bazaar']);
    expect(r.ok).toBe(false);
    expect(r.kind).toBe('wrong');
    expect(r.similarity).toBeLessThan(EN_FUZZY_THRESHOLD);
  });

  it('tries every alternate, not just the first', () => {
    expect(fuzzyMatch('shop', ['market', 'store', 'shop']).kind).toBe('exact');
  });

  it('rejects empty input and an empty target list', () => {
    expect(fuzzyMatch('', ['bazaar']).ok).toBe(false);
    expect(fuzzyMatch('   ', ['bazaar']).ok).toBe(false);
    expect(fuzzyMatch('bazaar', []).ok).toBe(false);
  });

  it('honours a caller-supplied threshold on a long target', () => {
    // `bazzar` / `bazaar` is one edit in six characters: similarity 0.833.
    expect(fuzzyMatch('bazzar', ['bazaar']).similarity).toBeCloseTo(0.833, 2);
    expect(fuzzyMatch('bazzar', ['bazaar'], 0.8).ok).toBe(true);
    expect(fuzzyMatch('bazzar', ['bazaar'], 0.9).ok).toBe(false);
  });

  it('keeps the threshold for a long word', () => {
    expect(fuzzyMatch('understand', ['understend']).ok).toBe(true);
    expect(fuzzyMatch('bazzar', ['bazaar']).ok).toBe(false);
  });
});

describe('short answers — 07 §15.1 AQ4', () => {
  it('pins the cutoff at 4 code points', () => {
    expect(C.scoring.shortAnswerMaxChars).toBe(4);
  });

  it('accepts one substitution, insertion, or deletion on a 3- or 4-character target', () => {
    const cases = [
      ['cut', 'cat'],
      ['cats', 'cat'],
      ['ca', 'cat'],
      ['dish', 'fish'],
      ['fishy', 'fish'],
      ['fis', 'fish'],
    ] as const;
    for (const [given, target] of cases) {
      const r = fuzzyMatch(given, [target]);
      expect(r, `${given} / ${target}`).toMatchObject({
        ok: true,
        kind: 'typo',
        corrected: target,
      });
      // Below the 0.85 threshold, so only the one-edit rule can accept it.
      expect(r.similarity, `${given} / ${target}`).toBeLessThan(EN_FUZZY_THRESHOLD);
    }
  });

  it('accepts that one edit even when the caller threshold would reject it', () => {
    expect(fuzzyMatch('cut', ['cat'], 0.99).kind).toBe('typo');
  });

  it('rejects two edits on a short target, whatever the similarity', () => {
    // `fishyy` / `fish` scores 0.667, which a 0.5 threshold would have allowed.
    expect(fuzzyMatch('cog', ['cat'], 0).ok).toBe(false);
    expect(fuzzyMatch('fast', ['fish'], 0).ok).toBe(false);
    expect(fuzzyMatch('fishyy', ['fish'], 0.5).kind).toBe('wrong');
  });

  it('measures length after normalisation, and a 5-character target uses the threshold', () => {
    // `fish.` normalises to four characters, so one deletion is a typo.
    expect(fuzzyMatch('fis', ['fish.']).kind).toBe('typo');
    // One edit in five characters scores at most 0.833, under 0.85.
    expect(fuzzyMatch('grate', ['grape']).ok).toBe(false);
    expect(fuzzyMatch('grapes', ['grape']).ok).toBe(false);
    expect(fuzzyMatch('grate', ['grape']).similarity).toBeCloseTo(0.8, 5);
  });

  it('picks the target that the rule accepts, and exact still wins', () => {
    // `carts` is closer (0.8) but a 5-character miss. `cat` is the one-edit match.
    expect(fuzzyMatch('cats', ['carts', 'cat'])).toMatchObject({
      ok: true,
      kind: 'typo',
      corrected: 'cat',
    });
    expect(fuzzyMatch('ca', ['a', 'cat']).corrected).toBe('cat');
    expect(fuzzyMatch('cat', ['cut', 'cat']).kind).toBe('exact');
  });
});

describe('exactMatch', () => {
  it('accepts a normalised match and nothing looser', () => {
    expect(exactMatch('  Went. ', ['went']).kind).toBe('exact');
    expect(exactMatch('wnt', ['went']).ok).toBe(false);
    // fill_blank / word_form stay exact: one edit on a short word is still wrong.
    expect(exactMatch('cut', ['cat']).kind).toBe('wrong');
    expect(exactMatch('fis', ['fish']).kind).toBe('wrong');
  });
});

describe('GQ14 — 1- and 2-letter answers are exact-only', () => {
  it('rejects one edit on a 1- or 2-letter target', () => {
    expect(fuzzyMatch('I', ['a']).ok).toBe(false);
    expect(fuzzyMatch('in', ['on']).ok).toBe(false);
    expect(fuzzyMatch('at', ['it']).ok).toBe(false);
  });

  it('still accepts them exactly, and one edit from 3 letters up', () => {
    expect(fuzzyMatch('on', ['on'])).toMatchObject({ ok: true, kind: 'exact' });
    expect(fuzzyMatch('cot', ['cat'])).toMatchObject({ ok: true, kind: 'typo' });
  });
});
