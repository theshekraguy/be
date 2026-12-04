import { describe, expect, it } from 'vitest';
import { answerLengthOf, withGapLength } from '../modules/learn/gapLength.js';

describe('withGapLength (P112)', () => {
  it('gives a typed gap its answer length', () => {
    expect(withGapLength({ type: 'word_form', lemma: 'go' }, 4)).toEqual({
      type: 'word_form',
      lemma: 'go',
      gapLength: 4,
    });
    expect(withGapLength({ type: 'fill_blank', template: 'I ___ fish' }, 3)).toMatchObject({
      gapLength: 3,
    });
  });

  it('leaves a chip gap, other types, and a missing or absurd length alone', () => {
    const chips = { type: 'fill_blank', chips: [{ id: 'a', text: 'go' }] };
    expect(withGapLength(chips, 2)).toBe(chips);
    const mcq = { type: 'mcq_text' };
    expect(withGapLength(mcq, 5)).toBe(mcq);
    const gap = { type: 'word_form' };
    expect(withGapLength(gap, null)).toBe(gap);
    expect(withGapLength(gap, 0)).toBe(gap);
    expect(withGapLength(gap, 201)).toBe(gap);
  });
});

describe('answerLengthOf', () => {
  it('counts code points of a single-string answer, as Postgres char_length does', () => {
    expect(answerLengthOf({ correct: 'went' })).toBe(4);
    expect(answerLengthOf({ correct: 'ইলিশ' })).toBe(4);
  });

  it('is null for a list answer or no key', () => {
    expect(answerLengthOf({ correct: ['a', 'b'] })).toBeNull();
    expect(answerLengthOf(null)).toBeNull();
    expect(answerLengthOf('went')).toBeNull();
  });
});
