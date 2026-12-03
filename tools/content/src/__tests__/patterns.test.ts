import { describe, expect, it } from 'vitest';
import {
  bareToken,
  confusionPairs,
  corrections,
  errorPatternSchema,
  errorSpan,
  lemmaPattern,
} from '../patterns.js';

describe('errorSpan', () => {
  it('is the differing tokens, as a half-open range of the wrong sentence', () => {
    const span = errorSpan('He don’t know', 'He doesn’t know');
    expect(span).toMatchObject({ start: 3, end: 8, replacement: 'doesn’t' });
  });

  it('is null when nothing differs', () => {
    expect(errorSpan('I go home', 'I go home')).toBeNull();
  });

  it('widens an insertion at the end to the previous word', () => {
    expect(errorSpan('I go', 'I go home')).toMatchObject({
      start: 2,
      end: 4,
      replacement: 'go home',
    });
  });

  it('widens a deletion at the end to the previous word', () => {
    expect(errorSpan('Let us go to', 'Let us go')).toMatchObject({
      start: 7,
      end: 12,
      replacement: 'go',
    });
  });

  it('covers a whole-sentence rewrite', () => {
    expect(errorSpan('Me want', 'I need it')).toMatchObject({
      start: 0,
      end: 7,
      replacement: 'I need it',
    });
  });

  it('handles a repeated word inserted or deleted', () => {
    expect(errorSpan('go', 'go go')).toMatchObject({ replacement: 'go go' });
    expect(errorSpan('go go', 'go')).toMatchObject({ start: 0, end: 5, replacement: 'go' });
  });
});

describe('corrections', () => {
  it('splits "A / B" into the primary and the alternatives', () => {
    expect(corrections({ wrongForm: 'x', correctForm: 'He went / He has gone' })).toEqual([
      'He went',
      'He has gone',
    ]);
  });
});

describe('confusionPairs', () => {
  it('keeps one-for-one word swaps, both ways, and nothing else', () => {
    const pairs = confusionPairs([
      { wrongForm: 'I have a doubt.', correctForm: 'I have a question.' },
      { wrongForm: 'I am student', correctForm: 'I am a student' },
      { wrongForm: 'Go home', correctForm: 'go home' },
      { wrongForm: 'same', correctForm: 'same' },
    ]);
    expect([...pairs.entries()].map(([k, v]) => [k, [...v]])).toEqual([
      ['doubt', ['question']],
      ['question', ['doubt']],
    ]);
  });
});

describe('errorPatternSchema', () => {
  it('reads the 13 §8 seed shape and drops the fields generation does not use', () => {
    const parsed = errorPatternSchema.parse({
      l1Locale: 'bn-BD',
      wrongForm: 'I am agree with you',
      correctForm: 'I agree with you',
      frequencyRank: 3,
      status: 'draft',
    });
    expect(parsed).toEqual({
      wrongForm: 'I am agree with you',
      correctForm: 'I agree with you',
      frequencyRank: 3,
    });
    expect(errorPatternSchema.safeParse({ wrongForm: ' ', correctForm: 'x' }).success).toBe(false);
  });
});

describe('lemmaPattern and bareToken', () => {
  it('matches whole words only, case-insensitively, multi-word lemmas included', () => {
    expect('The price is fine'.match(lemmaPattern('price'))).toEqual(['price']);
    expect('Prices rise'.match(lemmaPattern('price'))).toBeNull();
    expect('two per  kilo now'.match(lemmaPattern('per kilo'))).toEqual(['per  kilo']);
    expect('a (b) c'.match(lemmaPattern('(b)'))).toEqual(['(b)']);
  });

  it('strips edge punctuation and lowercases', () => {
    expect(bareToken('"Question?"')).toBe('question');
  });
});
