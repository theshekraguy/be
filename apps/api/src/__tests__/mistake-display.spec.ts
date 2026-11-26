import { describe, expect, it } from 'vitest';
import { mistakeDisplay, mistakePromptOf } from '../modules/review/mistake-display.js';

/** En dash, the separator the ledger uses between the two sides of a pair. */
const DASH = '\u2013';

const payload = {
  options: [
    { id: 'a', text: 'Hilsa' },
    { id: 'b', text: 'Prawn', textBn: 'চিংড়ি' },
  ],
  tiles: [
    { id: 't1', text: 'I' },
    { id: 't2', text: 'eat' },
  ],
  tokens: [{ id: 'k1', text: 'rice' }],
  chips: [
    { id: 'c1', text: 'went' },
    { id: 'c2', text: 'go' },
  ],
  left: [{ id: 'l1', text: 'fish' }],
  right: [{ id: 'r1', textBn: 'মাছ' }],
};

describe('mistakeDisplay', () => {
  it('uses an option’s text, and the id when the option is unknown', () => {
    const known = mistakeDisplay({ kind: 'option', optionId: 'b' }, 'a', payload);
    expect(known).toEqual({ givenAnswer: 'Prawn', expectedAnswer: 'Hilsa' });
    // `text` wins over `textBn` when both are present.
    expect(known.givenAnswer).not.toContain('চিংড়ি');

    const unknown = mistakeDisplay({ kind: 'option', optionId: 'zzz' }, 'also-missing', payload);
    expect(unknown).toEqual({ givenAnswer: 'zzz', expectedAnswer: 'also-missing' });
  });

  it('joins a sequence’s token texts with a space, falling back per id', () => {
    const shown = mistakeDisplay(
      { kind: 'sequence', tokenIds: ['t1', 't2', 'k1', 'nope'] },
      ['t1', 'missing'],
      payload,
    );
    expect(shown.givenAnswer).toBe('I eat rice nope');
    // An expected list joins with a comma, not a space.
    expect(shown.expectedAnswer).toBe('I, missing');
  });

  it('renders pairs as left – right, joined by a comma, with unknown ids intact', () => {
    const shown = mistakeDisplay(
      { kind: 'pairs', pairs: { l1: 'r1', gone: 'also' } },
      'unused',
      payload,
    );
    expect(shown.givenAnswer).toBe(`fish ${DASH} মাছ, gone ${DASH} also`);
  });

  it('returns typed text as typed, and a chip’s text', () => {
    expect(mistakeDisplay({ kind: 'text', text: 'hilsa' }, 'went', payload).givenAnswer).toBe(
      'hilsa',
    );
    // `went` is not an id, so the expected string stays the text.
    expect(mistakeDisplay({ kind: 'text', text: 'hilsa' }, 'went', payload).expectedAnswer).toBe(
      'went',
    );
    expect(mistakeDisplay({ kind: 'chip', chipId: 'c1' }, 'c2', payload)).toEqual({
      givenAnswer: 'went',
      expectedAnswer: 'go',
    });
    // A fill-blank tap is stored as an option whose id is a chip.
    expect(mistakeDisplay({ kind: 'option', optionId: 'c2' }, 'c1', payload).givenAnswer).toBe(
      'go',
    );
    expect(mistakeDisplay({ kind: 'chip', chipId: 'missing' }, '', payload).givenAnswer).toBe(
      'missing',
    );
  });

  it('renders a stored pairs key like the given answer, and an old empty list as nothing', () => {
    const grid = {
      left: [
        { id: 'l1', text: 'fish' },
        { id: 'l2', text: 'rice' },
        { id: 'l3', text: 'water' },
      ],
      right: [
        { id: 'r1', textBn: 'মাছ' },
        { id: 'r2', textBn: 'ভাত' },
        { id: 'r3', textBn: 'পানি' },
      ],
    };
    const pairs = { l1: 'r1', l2: 'r2', l3: 'r3' };
    const line = `fish ${DASH} মাছ, rice ${DASH} ভাত, water ${DASH} পানি`;
    const shown = mistakeDisplay({ kind: 'pairs', pairs }, { kind: 'pairs', pairs }, grid);
    expect(shown.givenAnswer).toBe(line);
    expect(shown.expectedAnswer).toBe(line);
    // Rows written before the pairs were stored keep `[]` and stay blank (P69).
    expect(mistakeDisplay({ kind: 'pairs', pairs }, [], grid).expectedAnswer).toBe('');
  });

  it('renders nothing for an answer shape the ledger does not display', () => {
    expect(mistakeDisplay({ kind: 'skipped' }, null, payload)).toEqual({
      givenAnswer: '',
      expectedAnswer: '',
    });
    expect(mistakeDisplay(1, { kind: 'text' }, null)).toEqual({
      givenAnswer: '',
      expectedAnswer: '',
    });
  });
});

describe('mistakePromptOf', () => {
  it('returns a bilingual prompt and null when the payload has none', () => {
    expect(
      mistakePromptOf({
        prompt: { bn: 'ইলিশ মাছের ইংরেজি কোনটি?', en: 'Which English word means ইলিশ?' },
      }),
    ).toEqual({ bn: 'ইলিশ মাছের ইংরেজি কোনটি?', en: 'Which English word means ইলিশ?' });
    expect(mistakePromptOf({ skillKey: 'vocabulary' })).toBeNull();
    expect(mistakePromptOf(null)).toBeNull();
    expect(mistakePromptOf({ prompt: { en: 'Which one?' } })).toBeNull();
    expect(mistakePromptOf({ prompt: 'not-localised' })).toBeNull();
  });
});
