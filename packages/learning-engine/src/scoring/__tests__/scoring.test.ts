import { describe, expect, it } from 'vitest';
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

  it('honours a caller-supplied threshold', () => {
    expect(fuzzyMatch('cat', ['cut'], 0.5).ok).toBe(true);
    expect(fuzzyMatch('cat', ['cut'], 0.9).ok).toBe(false);
  });

  it('penalises short words harder than long ones — the AQ4 open question', () => {
    // One edit in a 3-character word scores 0.67 and is rejected; the same edit in a
    // 10-character word scores 0.90 and is accepted. Much of the v0.1 vocabulary is
    // short, which is why 07 §15.1 AQ4 asks whether the rule should be length-aware.
    expect(fuzzyMatch('cat', ['cut']).ok).toBe(false);
    expect(fuzzyMatch('understand', ['understend']).ok).toBe(true);
    // And a 6-letter word with one transposed letter lands at 0.833 — just under the
    // 0.85 threshold, so "bazzar" for "bazaar" is currently marked wrong.
    expect(fuzzyMatch('bazzar', ['bazaar']).similarity).toBeCloseTo(0.833, 2);
    expect(fuzzyMatch('bazzar', ['bazaar']).ok).toBe(false);
  });
});

describe('exactMatch', () => {
  it('accepts a normalised match and nothing looser', () => {
    expect(exactMatch('  Went. ', ['went']).kind).toBe('exact');
    expect(exactMatch('wnt', ['went']).ok).toBe(false);
  });
});
