import { describe, expect, it } from 'vitest';
import type { AdminWordDetail } from '@boro/schemas';
import { AdminApiError } from '../api';
import { copy, wordsCandidate, wordsGap, wordsLastReview, wordsSense } from '../copy';
import {
  draftFromWord,
  initialPicks,
  isWordQueueStatus,
  pickByKey,
  pickedIds,
  togglePick,
  wordActionMessage,
  wordEdits,
  wordGapLines,
  wordKeyAction,
  wordProgress,
  wordQueueQuery,
  type KeyPress,
} from '../words';

const WORD = '01900000-0000-7000-8000-0000000000a1';
const SENSE = '01900000-0000-7000-8000-0000000000b1';
const SENSE_2 = '01900000-0000-7000-8000-0000000000b2';
const EX_1 = '01900000-0000-7000-8000-0000000000c1';
const EX_2 = '01900000-0000-7000-8000-0000000000c2';
const M = [
  '01900000-0000-7000-8000-0000000000d1',
  '01900000-0000-7000-8000-0000000000d2',
  '01900000-0000-7000-8000-0000000000d3',
] as const;
const AT = '2026-12-04T06:00:00.000Z';

function word(overrides: Partial<AdminWordDetail> = {}): AdminWordDetail {
  return {
    id: WORD,
    lemma: 'reluctant',
    pos: ['adj'],
    cefr: 'B2',
    band: 'medium',
    frequencyRank: 4211,
    ipaGb: '/rɪˈlʌktənt/',
    ipaUs: null,
    syllabification: null,
    audioGbId: null,
    audioUsId: null,
    wordFamily: [],
    status: 'in_review',
    updatedAt: AT,
    senses: [
      {
        id: SENSE,
        ordinal: 1,
        pos: 'adj',
        defSimpleEn: 'not wanting to do something',
        glossBn: 'অনিচ্ছুক',
        glossBn2: null,
        bdErrorNote: null,
        register: 'neutral',
        collocations: ['reluctant to admit'],
        synonyms: [],
        antonyms: [],
        status: 'draft',
        examples: [
          {
            id: EX_1,
            ordinal: 1,
            textEn: 'She was reluctant.',
            textBn: 'সে অনিচ্ছুক ছিল।',
            audioId: null,
            status: 'draft',
          },
          {
            id: EX_2,
            ordinal: 2,
            textEn: 'A reluctant nod.',
            textBn: null,
            audioId: null,
            status: 'draft',
          },
        ],
        mnemonics: M.map((id, i) => ({
          id,
          technique: 'sound_alike' as const,
          body: `candidate ${i + 1}`,
          bridge: null,
          status: i === 2 ? ('live' as const) : ('draft' as const),
          reviewedBy: null,
          reviewedAt: null,
        })),
      },
    ],
    packs: [],
    lastReview: null,
    ...overrides,
  };
}

const press = (key: string, mods: Partial<KeyPress> = {}): KeyPress => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe('wordKeyAction — the editor keyboard (T-071, P101)', () => {
  it('approves on Ctrl+Enter or ⌘+Enter, inside a text field or out of one', () => {
    for (const inField of [true, false]) {
      expect(wordKeyAction(press('Enter', { ctrlKey: true }), inField)).toEqual({
        kind: 'approve',
      });
      expect(wordKeyAction(press('Enter', { metaKey: true }), inField)).toEqual({
        kind: 'approve',
      });
    }
    expect(wordKeyAction(press('Enter'), false)).toBeNull();
    expect(wordKeyAction(press('Enter', { ctrlKey: true, altKey: true }), false)).toBeNull();
  });

  it('picks with 1, 2, 3, skips with s and rejects with x — only outside a text field', () => {
    expect(wordKeyAction(press('1'), false)).toEqual({ kind: 'pick', index: 0 });
    expect(wordKeyAction(press('3'), false)).toEqual({ kind: 'pick', index: 2 });
    expect(wordKeyAction(press('s'), false)).toEqual({ kind: 'skip' });
    expect(wordKeyAction(press('S', { shiftKey: true }), false)).toEqual({ kind: 'skip' });
    expect(wordKeyAction(press('x'), false)).toEqual({ kind: 'reject' });
    expect(wordKeyAction(press('X'), false)).toEqual({ kind: 'reject' });
    // Typing them in a field is text.
    for (const key of ['1', '2', '3', 's', 'x']) expect(wordKeyAction(press(key), true)).toBeNull();
  });

  it('ignores other keys, a 4th or 0th candidate, and modified letters (browser shortcuts)', () => {
    for (const key of ['0', '4', '9', 'a', 'Tab', 'Enter', 'ArrowRight']) {
      expect(wordKeyAction(press(key), false)).toBeNull();
    }
    expect(wordKeyAction(press('s', { ctrlKey: true }), false)).toBeNull();
    expect(wordKeyAction(press('1', { altKey: true }), false)).toBeNull();
    expect(wordKeyAction(press('x', { metaKey: true }), false)).toBeNull();
  });

  it('leaves a field on Escape, and does nothing with Escape outside one', () => {
    expect(wordKeyAction(press('Escape'), true)).toEqual({ kind: 'leave-field' });
    expect(wordKeyAction(press('Escape'), false)).toBeNull();
  });
});

describe('picks', () => {
  it('starts on the live candidate, toggles, and the number keys reach the first sense only', () => {
    const w = word();
    const start = initialPicks(w);
    expect(start).toEqual({ [SENSE]: M[2] });
    const one = pickByKey(w, start, 0);
    expect(pickedIds(one)).toEqual([M[0]]);
    expect(pickedIds(pickByKey(w, one, 0))).toEqual([]);
    // No such candidate: unchanged.
    expect(pickByKey(w, one, 5)).toBe(one);
    expect(pickByKey(word({ senses: [] }), one, 0)).toBe(one);
    expect(togglePick({ [SENSE_2]: null }, SENSE_2, M[1])).toEqual({ [SENSE_2]: M[1] });
  });
});

describe('wordEdits — what a save sends', () => {
  it('sends nothing for an untouched form', () => {
    const w = word();
    expect(wordEdits(w, draftFromWord(w))).toEqual({ kind: 'none' });
  });

  it('sends only changed fields, trimmed; blank IPA and an empty select clear them', () => {
    const w = word();
    const d = draftFromWord(w);
    const edited = {
      ...d,
      cefr: '' as const,
      ipaGb: '  ',
      ipaUs: ' /rɪˈlʌktənt/ ',
      senses: {
        [SENSE]: {
          defSimpleEn: d.senses[SENSE]?.defSimpleEn ?? '',
          glossBn: ' অনিচ্ছুক, রাজি নয় ',
          glossBn2: '',
          bdErrorNote: '',
          collocations: 'reluctant to admit\n\n deeply reluctant ',
        },
      },
      examples: {
        ...d.examples,
        [EX_2]: { textEn: 'A reluctant nod.', textBn: 'অনিচ্ছায় মাথা নাড়া।' },
      },
    };
    expect(wordEdits(w, edited)).toEqual({
      kind: 'edit',
      body: {
        cefr: null,
        ipaGb: null,
        ipaUs: '/rɪˈlʌktənt/',
        senses: [
          {
            id: SENSE,
            glossBn: 'অনিচ্ছুক, রাজি নয়',
            collocations: ['reluctant to admit', 'deeply reluctant'],
          },
        ],
        examples: [{ id: EX_2, textBn: 'অনিচ্ছায় মাথা নাড়া।' }],
      },
    });
  });

  it('refuses to blank a definition, an English example or a Bangla text that exists', () => {
    const w = word();
    const d = draftFromWord(w);
    const sense = d.senses[SENSE];
    if (sense === undefined) throw new Error('fixture');
    expect(wordEdits(w, { ...d, senses: { [SENSE]: { ...sense, defSimpleEn: ' ' } } })).toEqual({
      kind: 'invalid',
    });
    expect(wordEdits(w, { ...d, senses: { [SENSE]: { ...sense, glossBn: '' } } })).toEqual({
      kind: 'invalid',
    });
    expect(
      wordEdits(w, { ...d, examples: { ...d.examples, [EX_1]: { textEn: 'x', textBn: '' } } }),
    ).toEqual({ kind: 'invalid' });
    expect(
      wordEdits(w, { ...d, examples: { ...d.examples, [EX_1]: { textEn: '', textBn: 'x' } } }),
    ).toEqual({ kind: 'invalid' });
    // An absent Bangla text left blank is not a change.
    expect(
      wordEdits(w, {
        ...d,
        examples: { ...d.examples, [EX_2]: { textEn: 'A reluctant nod.', textBn: ' ' } },
      }),
    ).toEqual({ kind: 'none' });
  });

  it('changes an English text and the band', () => {
    const w = word();
    const d = draftFromWord(w);
    expect(
      wordEdits(w, {
        ...d,
        band: 'advanced',
        senses: {
          [SENSE]: {
            defSimpleEn: 'unwilling',
            glossBn: 'অনিচ্ছুক',
            glossBn2: '',
            bdErrorNote: '',
            collocations: 'reluctant to admit',
          },
        },
        examples: {
          ...d.examples,
          [EX_1]: { textEn: 'She was unwilling.', textBn: 'সে অনিচ্ছুক ছিল।' },
        },
      }),
    ).toEqual({
      kind: 'edit',
      body: {
        band: 'advanced',
        senses: [{ id: SENSE, defSimpleEn: 'unwilling' }],
        examples: [{ id: EX_1, textEn: 'She was unwilling.' }],
      },
    });
  });
});

describe('the second gloss and the BD-error note — DBQ12 (c), (d)', () => {
  it('sends each when it changes, trimmed, and refuses to blank one that exists', () => {
    const w = word();
    const d = draftFromWord(w);
    const sense = d.senses[SENSE];
    if (sense === undefined) throw new Error('fixture');
    expect(sense.glossBn2).toBe('');
    expect(sense.bdErrorNote).toBe('');
    expect(
      wordEdits(w, {
        ...d,
        senses: { [SENSE]: { ...sense, glossBn2: ' রাজি নয় ', bdErrorNote: ' ভুল হয়। ' } },
      }),
    ).toEqual({
      kind: 'edit',
      body: { senses: [{ id: SENSE, glossBn2: 'রাজি নয়', bdErrorNote: 'ভুল হয়।' }] },
    });
    // An absent one left blank is no change; an existing one blanked is refused.
    const withBoth = word({
      senses: w.senses.map((s) => ({ ...s, glossBn2: 'রাজি নয়', bdErrorNote: 'ভুল হয়।' })),
    });
    const d2 = draftFromWord(withBoth);
    const s2 = d2.senses[SENSE];
    if (s2 === undefined) throw new Error('fixture');
    expect(s2.glossBn2).toBe('রাজি নয়');
    expect(wordEdits(withBoth, d2)).toEqual({ kind: 'none' });
    expect(wordEdits(withBoth, { ...d2, senses: { [SENSE]: { ...s2, glossBn2: ' ' } } })).toEqual({
      kind: 'invalid',
    });
    expect(wordEdits(withBoth, { ...d2, senses: { [SENSE]: { ...s2, bdErrorNote: '' } } })).toEqual(
      { kind: 'invalid' },
    );
  });
});

describe('the word family — CSQ15', () => {
  it('edits the family as one form per line, trimmed, and sends the whole list', () => {
    const w = word({ wordFamily: ['reluctance (n)'] });
    const d = draftFromWord(w);
    expect(d.wordFamily).toBe('reluctance (n)');
    expect(wordEdits(w, d)).toEqual({ kind: 'none' });
    expect(wordEdits(w, { ...d, wordFamily: ' reluctance (n) \n\n reluctantly (adv)' })).toEqual({
      kind: 'edit',
      body: { wordFamily: ['reluctance (n)', 'reluctantly (adv)'] },
    });
    // Emptying the field empties the list.
    expect(wordEdits(w, { ...d, wordFamily: '  ' })).toEqual({
      kind: 'edit',
      body: { wordFamily: [] },
    });
  });
});

describe('wordGapLines — a WORD_NOT_READY refusal (NQ5)', () => {
  it('names where each gap is and what is missing, in the server order', () => {
    const err = new AdminApiError(422, 'WORD_NOT_READY', [
      { path: 'senses.0.glossBn', code: 'too_few_glosses' },
      { path: 'senses.0.examples.1.textBn', code: 'example_bn_missing' },
      { path: 'audio', code: 'word_audio_missing' },
      { path: 'senses.7', code: 'no_sense' },
      { path: 'packs', code: 'a_future_code' },
    ]);
    expect(wordGapLines(word(), err)).toEqual([
      `Sense 1 (adj): ${wordsGap.too_few_glosses}`,
      `Sense 1 (adj), example 2: ${wordsGap.example_bn_missing}`,
      `Word: ${wordsGap.word_audio_missing}`,
      // A sense the screen does not have is the word's; an unknown code shows as itself.
      `Word: ${wordsGap.no_sense}`,
      'Word: a_future_code',
    ]);
    expect(wordActionMessage(err)).toBe(copy.wordsNotReady);
  });

  it('is empty for any other failure', () => {
    expect(wordGapLines(word(), new AdminApiError(422, 'VALIDATION_FAILED', []))).toEqual([]);
    expect(wordGapLines(word(), new Error('network'))).toEqual([]);
  });
});

describe('queue and copy helpers', () => {
  it('builds the queue query and recognises a status', () => {
    expect(wordQueueQuery('in_review')).toBe('status=in_review');
    expect(wordQueueQuery('draft', 'abc')).toBe('status=draft&cursor=abc');
    expect(wordQueueQuery('draft', '')).toBe('status=draft');
    expect(isWordQueueStatus('live')).toBe(true);
    expect(isWordQueueStatus('retired')).toBe(false);
  });

  it('maps a failure to its message', () => {
    expect(wordActionMessage(new AdminApiError(403, 'FORBIDDEN'))).toBe(copy.wordsForbidden);
    expect(wordActionMessage(new AdminApiError(409, 'CONFLICT'))).toBe(copy.wordsConflict);
    expect(wordActionMessage(new AdminApiError(422, 'VALIDATION_FAILED'))).toBe(copy.wordsInvalid);
    expect(wordActionMessage(new Error('network'))).toBe(copy.unexpected);
  });

  it('formats progress, senses, candidates and the last review', () => {
    expect(wordProgress(12, 340)).toBe('12 / 340');
    expect(wordsSense(2, 'verb')).toBe('Sense 2 (verb)');
    expect(wordsCandidate(0, 'story', true)).toBe('1 · story');
    expect(wordsCandidate(3, 'story', false)).toBe('story');
    expect(wordsLastReview('approve', 'u1', 't', null)).toBe('Approved by u1 at t');
    expect(wordsLastReview('reject', null, 't', 'why')).toBe('Rejected by system at t: why');
  });
});
