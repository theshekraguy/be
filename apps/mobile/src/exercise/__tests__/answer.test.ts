import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import { CompleteSessionRequest, SubmittedAnswer } from '@boro/schemas';
import type { Exercise } from '@boro/schemas';
import {
  MAX_ELAPSED_MS,
  answerRequest,
  completionBody,
  elapsedMs,
  expectedLabel,
  expectedPairsLabel,
  initialDraft,
  noteDictationPlay,
  optionChipState,
  optionLabel,
  pairVerdicts,
  replayOpen,
  revealedAnswerLabel,
  toSubmittedAnswer,
  wordFormTemplate,
  gradeCue,
} from '../answer';

function exercise(partial: Record<string, unknown>): Exercise {
  return partial as Exercise;
}

describe('toSubmittedAnswer', () => {
  it('maps an option chip for both multiple-choice types, and holds an empty choice', () => {
    expect(toSubmittedAnswer({ type: 'mcq_text', optionId: 'a' })).toEqual({
      kind: 'option',
      optionId: 'a',
    });
    expect(toSubmittedAnswer({ type: 'mcq_audio', optionId: 'b' })).toEqual({
      kind: 'option',
      optionId: 'b',
    });
    expect(toSubmittedAnswer({ type: 'mcq_text', optionId: null })).toBeNull();
  });

  it('maps tile ids in order, and holds an empty tray', () => {
    const tokenIds = ['t1', 't2'];
    const answer = toSubmittedAnswer({ type: 'tap_build', tokenIds });
    expect(answer).toEqual({ kind: 'sequence', tokenIds: ['t1', 't2'] });
    expect(toSubmittedAnswer({ type: 'tap_build', tokenIds: [] })).toBeNull();
    tokenIds.push('t3');
    expect(answer).toEqual({ kind: 'sequence', tokenIds: ['t1', 't2'] });
  });

  it('maps a finished grid and holds a partial one', () => {
    const pairs = { l1: 'r1', l2: 'r2' };
    expect(toSubmittedAnswer({ type: 'match_pairs', pairs, leftCount: 3 })).toBeNull();
    expect(toSubmittedAnswer({ type: 'match_pairs', pairs: {}, leftCount: 0 })).toBeNull();
    const answer = toSubmittedAnswer({ type: 'match_pairs', pairs, leftCount: 2 });
    expect(answer).toEqual({ kind: 'pairs', pairs: { l1: 'r1', l2: 'r2' } });
    pairs.l1 = 'r9';
    expect(answer).toEqual({ kind: 'pairs', pairs: { l1: 'r1', l2: 'r2' } });
  });

  it('maps typed text and a chip id, and holds an empty gap', () => {
    expect(
      toSubmittedAnswer({ type: 'fill_blank', value: { kind: 'text', text: ' Went ' } }),
    ).toEqual({ kind: 'text', text: ' Went ' });
    expect(toSubmittedAnswer({ type: 'fill_blank', value: { kind: 'chip', id: 'c1' } })).toEqual({
      kind: 'option',
      optionId: 'c1',
    });
    expect(
      toSubmittedAnswer({ type: 'fill_blank', value: { kind: 'text', text: '   ' } }),
    ).toBeNull();
    expect(toSubmittedAnswer({ type: 'fill_blank', value: null })).toBeNull();
  });

  it('returns null for a type this screen cannot grade', () => {
    expect(toSubmittedAnswer({ type: 'unsupported' })).toBeNull();
  });

  it('maps typed text for translate, word form and mnemonic, and holds empty text', () => {
    for (const type of ['type_translate_en', 'word_form', 'mnemonic_recall'] as const) {
      expect(toSubmittedAnswer({ type, text: ' went ' })).toEqual({ kind: 'text', text: ' went ' });
      expect(toSubmittedAnswer({ type, text: '' })).toBeNull();
      expect(toSubmittedAnswer({ type, text: '   ' })).toBeNull();
    }
  });

  it('maps dictation text and ignores how many times the clip was played', () => {
    expect(toSubmittedAnswer({ type: 'dictation', text: 'hilsa', plays: 2 })).toEqual({
      kind: 'text',
      text: 'hilsa',
    });
    expect(toSubmittedAnswer({ type: 'dictation', text: ' \n ', plays: 1 })).toBeNull();
  });

  it('maps a span and a replacement together, and holds either half alone', () => {
    expect(
      toSubmittedAnswer({
        type: 'error_correct',
        span: { start: 2, end: 6 },
        text: 'went',
      }),
    ).toEqual({ kind: 'span_and_text', span: { start: 2, end: 6 }, text: 'went' });
    expect(toSubmittedAnswer({ type: 'error_correct', span: null, text: 'went' })).toBeNull();
    expect(
      toSubmittedAnswer({ type: 'error_correct', span: { start: 2, end: 6 }, text: '  ' }),
    ).toBeNull();
    expect(
      toSubmittedAnswer({ type: 'error_correct', span: { start: 4, end: 4 }, text: 'went' }),
    ).toBeNull();
  });

  it('produces a value the answer contract accepts', () => {
    const cases = [
      toSubmittedAnswer({ type: 'mcq_text', optionId: 'a' }),
      toSubmittedAnswer({ type: 'tap_build', tokenIds: ['t1'] }),
      toSubmittedAnswer({ type: 'match_pairs', pairs: { l1: 'r1' }, leftCount: 1 }),
      toSubmittedAnswer({ type: 'fill_blank', value: { kind: 'text', text: 'went' } }),
      toSubmittedAnswer({ type: 'fill_blank', value: { kind: 'chip', id: 'c1' } }),
      toSubmittedAnswer({ type: 'type_translate_en', text: 'I went' }),
      toSubmittedAnswer({ type: 'word_form', text: 'went' }),
      toSubmittedAnswer({ type: 'mnemonic_recall', text: 'river' }),
      toSubmittedAnswer({ type: 'dictation', text: 'hilsa', plays: 1 }),
      toSubmittedAnswer({
        type: 'error_correct',
        span: { start: 0, end: 4 },
        text: 'went',
      }),
    ];
    for (const answer of cases) {
      expect(SubmittedAnswer.parse(answer)).toEqual(answer);
    }
  });
});

describe('optionLabel', () => {
  it('prefers text, then textBn, and skips an empty string', () => {
    expect(optionLabel({ id: 'a', text: 'fish' })).toBe('fish');
    expect(optionLabel({ id: 'a', textBn: 'মাছ' })).toBe('মাছ');
    expect(optionLabel({ id: 'a', text: '', textBn: 'মাছ' })).toBe('মাছ');
    expect(optionLabel({ id: 'a', text: 'fish', textBn: 'মাছ' })).toBe('fish');
    expect(optionLabel({ id: 'a' })).toBeNull();
  });
});

describe('expectedLabel', () => {
  const mcq = {
    type: 'mcq_text',
    options: [{ id: 'a', text: 'river' }, { id: 'b', text: 'boat' }, { id: 'c' }],
  };

  it('resolves option ids for both choice types, and joins several', () => {
    expect(expectedLabel(mcq, 'a')).toBe('river');
    expect(expectedLabel({ ...mcq, type: 'mcq_audio' }, ['b', 'c'])).toBe('boat, c');
  });

  it('resolves a tap_build sequence to the sentence, keeping an unknown id', () => {
    const tiles = [
      { id: 't1', text: 'I' },
      { id: 't2', text: 'eat' },
      { id: 't3', text: 'rice' },
    ];
    expect(expectedLabel({ type: 'tap_build', tiles }, ['t1', 't2', 't3'])).toBe('I eat rice');
    expect(expectedLabel({ type: 'tap_build', tiles }, ['t1', 'nope'])).toBe('I nope');
  });

  it('shows a typed gap as text, and a chip id as the chip', () => {
    const chips = [
      { id: 'c1', text: 'went' },
      { id: 'c2', text: 'go' },
    ];
    expect(expectedLabel({ type: 'fill_blank', chips }, 'went')).toBe('went');
    expect(expectedLabel({ type: 'fill_blank', chips }, 'c1')).toBe('went');
  });

  it('resolves a match id when one was sent, and shows nothing for an empty list', () => {
    const source = {
      type: 'match_pairs',
      left: [{ id: 'l1', text: 'fish' }],
      right: [{ id: 'r1', textBn: 'মাছ' }],
    };
    expect(expectedLabel(source, [])).toBeNull();
    expect(expectedLabel(source, 'r1')).toBe('মাছ');
  });

  it('shows nothing when the server omitted the answer', () => {
    expect(expectedLabel(mcq, undefined)).toBeNull();
  });

  it('shows a typed answer, and an error_correct replacement, as the server sent it', () => {
    expect(expectedLabel({ type: 'type_translate_en' }, 'I went home')).toBe('I went home');
    expect(expectedLabel({ type: 'dictation' }, 'hilsa')).toBe('hilsa');
    expect(expectedLabel({ type: 'word_form' }, 'went')).toBe('went');
    expect(expectedLabel({ type: 'mnemonic_recall' }, 'river')).toBe('river');
    expect(expectedLabel({ type: 'error_correct' }, 'went')).toBe('went');
  });
});

describe('pairVerdicts', () => {
  const expected = { l1: 'r1', l2: 'r2', l3: 'r3' };

  it('marks each pair the learner made, and returns nothing when the server sent no map', () => {
    expect(pairVerdicts({ l1: 'r1', l2: 'r1' }, expected)).toEqual({
      l1: 'correct',
      l2: 'wrong',
    });
    expect(pairVerdicts({ l1: 'r2', l2: 'r1', l3: 'r3' }, expected)).toEqual({
      l1: 'wrong',
      l2: 'wrong',
      l3: 'correct',
    });
    expect(pairVerdicts({ l1: 'r1' }, undefined)).toBeUndefined();
    expect(pairVerdicts({}, expected)).toEqual({});
  });
});

describe('expectedPairsLabel', () => {
  const source = {
    type: 'match_pairs',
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
  const line = 'fish \u2013 মাছ, rice \u2013 ভাত, water \u2013 পানি';

  it('joins the exercise labels the way the ledger does, in Bangla and English', () => {
    expect(expectedPairsLabel(source, pairs)).toBe(line);
    expect(expectedPairsLabel(source, { l1: 'missing' })).toBe('fish \u2013 missing');
    expect(expectedPairsLabel(source, {})).toBeNull();
    expect(expectedPairsLabel(source, undefined)).toBeNull();

    const bn = createTranslator('bn', false);
    const en = createTranslator('en', false);
    expect(bn.t('lesson.correctAnswer', { answer: line })).toBe(`সঠিক উত্তর: ${line}`);
    expect(en.t('lesson.correctAnswer', { answer: line })).toBe(`Correct answer: ${line}`);
  });

  it('prefers the pairs line, and falls back to expected when there are none', () => {
    expect(revealedAnswerLabel(source, { expected: [], expectedPairs: pairs })).toBe(line);
    expect(revealedAnswerLabel(source, { expected: [] })).toBeNull();
    expect(
      revealedAnswerLabel(
        { type: 'mcq_text', options: [{ id: 'a', text: 'river' }] },
        { expected: 'a' },
      ),
    ).toBe('river');
  });
});

describe('initialDraft', () => {
  it('starts each drawn type empty', () => {
    expect(initialDraft(exercise({ type: 'mcq_text' }))).toEqual({
      type: 'mcq_text',
      optionId: null,
    });
    expect(initialDraft(exercise({ type: 'mcq_audio' }))).toEqual({
      type: 'mcq_audio',
      optionId: null,
    });
    expect(initialDraft(exercise({ type: 'tap_build' }))).toEqual({
      type: 'tap_build',
      tokenIds: [],
    });
    expect(initialDraft(exercise({ type: 'match_pairs', left: [{}, {}, {}] }))).toEqual({
      type: 'match_pairs',
      pairs: {},
      leftCount: 3,
    });
    expect(initialDraft(exercise({ type: 'fill_blank' }))).toEqual({
      type: 'fill_blank',
      value: null,
    });
    expect(initialDraft(exercise({ type: 'type_translate_en' }))).toEqual({
      type: 'type_translate_en',
      text: '',
    });
    expect(initialDraft(exercise({ type: 'word_form' }))).toEqual({ type: 'word_form', text: '' });
    expect(initialDraft(exercise({ type: 'mnemonic_recall' }))).toEqual({
      type: 'mnemonic_recall',
      text: '',
    });
    expect(initialDraft(exercise({ type: 'dictation' }))).toEqual({
      type: 'dictation',
      text: '',
      plays: 0,
    });
    expect(initialDraft(exercise({ type: 'error_correct' }))).toEqual({
      type: 'error_correct',
      span: null,
      text: '',
    });
    expect(initialDraft(exercise({ type: 'speak_repeat' }))).toEqual({ type: 'unsupported' });
  });
});

describe('wordFormTemplate', () => {
  it('puts the lemma in brackets beside the first gap', () => {
    expect(wordFormTemplate('She ___ home.', 'go')).toBe('She ___ (go) home.');
    expect(wordFormTemplate('___ now', 'be')).toBe('___ (be) now');
    expect(wordFormTemplate('___ and ___', 'go')).toBe('___ (go) and ___');
    expect(wordFormTemplate('hello', 'go')).toBe('hello (go)');
  });
});

describe('dictation replays', () => {
  const draft = { type: 'dictation' as const, text: 'hilsa', plays: 0 };

  it('counts a play until the cap, then refuses another', () => {
    expect(replayOpen(0, 2)).toBe(true);
    expect(replayOpen(1, 2)).toBe(true);
    expect(replayOpen(2, 2)).toBe(false);
    const once = noteDictationPlay(draft, 2);
    expect(once).toEqual({ type: 'dictation', text: 'hilsa', plays: 1 });
    const twice = noteDictationPlay(once ?? draft, 2);
    expect(twice).toEqual({ type: 'dictation', text: 'hilsa', plays: 2 });
    expect(noteDictationPlay(twice ?? draft, 2)).toBeNull();
    expect(draft.plays).toBe(0);
  });
});

describe('optionChipState', () => {
  it('marks only the chosen chip until the server answers', () => {
    expect(optionChipState('a', 'a', null)).toBe('selected');
    expect(optionChipState('b', 'a', null)).toBe('default');
    expect(optionChipState('a', null, null)).toBe('default');
  });

  it('marks the chosen chip correct, and the others locked, on a hit', () => {
    const settled = { correct: true };
    expect(optionChipState('a', 'a', settled)).toBe('correct');
    expect(optionChipState('b', 'a', settled)).toBe('disabled');
  });

  it('marks the expected chip correct and the chosen one wrong on a miss', () => {
    const settled = { correct: false, expected: 'a' };
    expect(optionChipState('a', 'b', settled)).toBe('correct');
    expect(optionChipState('b', 'b', settled)).toBe('wrong');
    expect(optionChipState('c', 'b', settled)).toBe('disabled');
    expect(optionChipState('a', 'b', { correct: false, expected: ['a', 'd'] })).toBe('correct');
  });
});

describe('elapsedMs', () => {
  it('clamps into the range the answer contract accepts', () => {
    expect(elapsedMs(1_000, 1_500)).toBe(500);
    expect(elapsedMs(2_000, 1_000)).toBe(0);
    expect(elapsedMs(0, MAX_ELAPSED_MS + 5_000)).toBe(MAX_ELAPSED_MS);
    expect(elapsedMs(Number.NaN, 10)).toBe(0);
  });
});

describe('answerRequest', () => {
  it('carries the answer and leaves hint and explain off', () => {
    expect(
      answerRequest({
        itemId: 'item-1',
        answer: { kind: 'option', optionId: 'a' },
        elapsedMs: 1200,
        attemptNo: 2,
        clientTs: '2026-11-19T00:00:00.000Z',
        tzOffsetMinutes: 360,
      }),
    ).toEqual({
      itemId: 'item-1',
      answer: { kind: 'option', optionId: 'a' },
      elapsedMs: 1200,
      attemptNo: 2,
      usedHint: false,
      usedExplain: false,
      clientTs: '2026-11-19T00:00:00.000Z',
      tzOffsetMinutes: 360,
    });
  });
});

describe('completionBody', () => {
  const items = [
    { itemId: 'a', skillKey: 'vocabulary' as const },
    { itemId: 'b', skillKey: 'grammar' as const },
  ];

  it('lists every queued item, in the original order, once each was solved', () => {
    const solved = new Map([
      ['b', { attempts: 2, elapsedMs: 800 }],
      ['a', { attempts: 1, elapsedMs: 400 }],
    ]);
    const body = completionBody(items, solved, '2026-11-19T00:00:00.000Z', 360);
    expect(CompleteSessionRequest.parse(body)).toEqual({
      clientCompletedAt: '2026-11-19T00:00:00.000Z',
      tzOffsetMinutes: 360,
      answers: [
        { itemId: 'a', correct: true, attempts: 1, elapsedMs: 400, skillKey: 'vocabulary' },
        { itemId: 'b', correct: true, attempts: 2, elapsedMs: 800, skillKey: 'grammar' },
      ],
    });
  });

  it('returns null until every item is solved, and for an empty queue', () => {
    expect(
      completionBody(items, new Map([['a', { attempts: 1, elapsedMs: 1 }]]), 't', 360),
    ).toBeNull();
    expect(completionBody([], new Map(), 't', 360)).toBeNull();
  });
});

describe('gradeCue', () => {
  it('announces a new grade as right or wrong', () => {
    expect(gradeCue({ correct: true }, undefined)).toBe('correct');
    expect(gradeCue({ correct: false }, { correct: true })).toBe('wrong');
  });

  it('is silent with no grade, and for the response it already announced', () => {
    const graded = { correct: true };
    expect(gradeCue(undefined, undefined)).toBeNull();
    expect(gradeCue(graded, graded)).toBeNull();
  });
});
