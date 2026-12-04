import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { C } from '../../constants.js';
import {
  classifyCaptureInput,
  extractCaptureTokens,
  lemmaCandidates,
  myWordState,
  normaliseCapture,
  type CaptureStatus,
} from '../myWords.js';

describe('normaliseCapture — T-046', () => {
  it('lower-cases, trims, collapses spaces and drops edge punctuation', () => {
    expect(normaliseCapture('  Bazaar. ')).toBe('bazaar');
    expect(normaliseCapture('"Look   AFTER"')).toBe('look after');
    expect(normaliseCapture('(hello),')).toBe('hello');
  });

  it('keeps an inner apostrophe or hyphen, and folds curly ones', () => {
    expect(normaliseCapture('Don’t')).toBe("don't");
    expect(normaliseCapture('well‐known')).toBe('well-known');
  });

  it('refuses text that is no English word or phrase', () => {
    expect(normaliseCapture('')).toBeNull();
    expect(normaliseCapture('   ...  ')).toBeNull();
    expect(normaliseCapture('বাজার')).toBeNull();
    expect(normaliseCapture('c0vid')).toBeNull();
    expect(normaliseCapture('a.b')).toBeNull();
  });

  it(`refuses more than ${C.myWords.maxPhraseWords} words`, () => {
    const words = Array.from({ length: C.myWords.maxPhraseWords }, () => 'go');
    expect(normaliseCapture(words.join(' '))).toBe(words.join(' '));
    expect(normaliseCapture([...words, 'go'].join(' '))).toBeNull();
  });

  it('is idempotent: a normalised capture normalises to itself (property)', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (raw) => {
        const once = normaliseCapture(raw);
        if (once !== null) expect(normaliseCapture(once)).toBe(once);
      }),
    );
  });
});

describe('extractCaptureTokens — paste a sentence', () => {
  it('returns distinct words in first-seen order', () => {
    expect(extractCaptureTokens('The bazaar was busy; the BAZAAR closed.', 10)).toEqual([
      'the',
      'bazaar',
      'was',
      'busy',
      'closed',
    ]);
  });

  it('skips Bangla, digits and emoji, and keeps inner apostrophes', () => {
    expect(extractCaptureTokens('আমি bought 3 mangoes 🥭 — it’s hot', 10)).toEqual([
      'bought',
      'mangoes',
      "it's",
      'hot',
    ]);
  });

  it('stops at max', () => {
    expect(extractCaptureTokens('one two three four', 2)).toEqual(['one', 'two']);
  });

  it('every token is itself a valid one-word capture (property)', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), (text) => {
        for (const token of extractCaptureTokens(text, 50)) {
          expect(normaliseCapture(token)).toBe(token);
        }
      }),
    );
  });
});

describe('classifyCaptureInput', () => {
  it('reads one word as a word', () => {
    expect(classifyCaptureInput('  Bazaar! ', 20)).toEqual({ kind: 'word', text: 'bazaar' });
  });

  it('offers a short phrase whole, then its words', () => {
    expect(classifyCaptureInput('look after', 20)).toEqual({
      kind: 'sentence',
      phrase: 'look after',
      tokens: ['look', 'after'],
    });
  });

  it('offers a sentence word by word, with no phrase', () => {
    expect(classifyCaptureInput('I went to the bazaar, then home.', 20)).toEqual({
      kind: 'sentence',
      phrase: null,
      tokens: ['i', 'went', 'to', 'the', 'bazaar', 'then', 'home'],
    });
  });

  it('says none when there is no English word', () => {
    expect(classifyCaptureInput('বাজার ১২৩', 20)).toEqual({ kind: 'none' });
  });
});

describe('lemmaCandidates — the fast path guess', () => {
  it('always tries the text itself first', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z]{1,12}$/), (w) => {
        expect(lemmaCandidates(w)[0]).toBe(w);
      }),
    );
  });

  it.each([
    ['mangoes', 'mango'],
    ['cities', 'city'],
    ['uses', 'use'],
    ['carried', 'carry'],
    ['walked', 'walk'],
    ['used', 'use'],
    ['stopped', 'stop'],
    ['running', 'run'],
    ['making', 'make'],
    ['teacher’s'.replace('’', "'"), 'teacher'],
  ])('%s can reach %s', (form, lemma) => {
    expect(lemmaCandidates(form)).toContain(lemma);
  });

  it('never leaves a stem shorter than minStemChars', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z]{1,12}$/), (w) => {
        for (const c of lemmaCandidates(w).slice(1)) {
          expect(c.length).toBeGreaterThanOrEqual(C.myWords.minStemChars);
        }
      }),
    );
    expect(lemmaCandidates('bed')).toEqual(['bed']);
  });

  it('does not undouble a double l or s', () => {
    expect(lemmaCandidates('called')).toContain('call');
    expect(lemmaCandidates('called')).not.toContain('cal');
    expect(lemmaCandidates('passed')).toContain('pass');
  });

  it('varies only the first word of a phrase', () => {
    expect(lemmaCandidates('looked after')).toEqual(['looked after', 'look after', 'looke after']);
  });

  it('has no duplicates (property)', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z']{1,14}$/), (w) => {
        const c = lemmaCandidates(w);
        expect(new Set(c).size).toBe(c.length);
      }),
    );
  });
});

describe('myWordState', () => {
  const statuses: CaptureStatus[] = [
    'queued',
    'matched',
    'drafted',
    'approved',
    'rejected',
    'failed',
  ];

  it('is ready only for a matched or approved capture of a live word', () => {
    for (const s of statuses) {
      expect(myWordState(s, true) === 'ready').toBe(s === 'matched' || s === 'approved');
      expect(myWordState(s, false)).not.toBe('ready');
    }
  });

  it('shows the AI-draft badge only for a draft', () => {
    for (const s of statuses) {
      expect(myWordState(s, false) === 'ai_draft').toBe(s === 'drafted');
    }
  });

  it('maps the rest', () => {
    expect(myWordState('queued', false)).toBe('pending');
    expect(myWordState('failed', false)).toBe('pending');
    expect(myWordState('matched', false)).toBe('pending');
    expect(myWordState('rejected', false)).toBe('unavailable');
  });
});
