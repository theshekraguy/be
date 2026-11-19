import { describe, expect, it } from 'vitest';
import { CompleteSessionRequest, SubmittedAnswer } from '@boro/schemas';
import {
  MAX_ELAPSED_MS,
  answerRequest,
  completionBody,
  elapsedMs,
  expectedLabel,
  optionChipState,
  optionLabel,
  toSubmittedAnswer,
} from '../answer';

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

  it('produces a value the answer contract accepts', () => {
    const cases = [
      toSubmittedAnswer({ type: 'mcq_text', optionId: 'a' }),
      toSubmittedAnswer({ type: 'tap_build', tokenIds: ['t1'] }),
      toSubmittedAnswer({ type: 'match_pairs', pairs: { l1: 'r1' }, leftCount: 1 }),
      toSubmittedAnswer({ type: 'fill_blank', value: { kind: 'text', text: 'went' } }),
      toSubmittedAnswer({ type: 'fill_blank', value: { kind: 'chip', id: 'c1' } }),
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
