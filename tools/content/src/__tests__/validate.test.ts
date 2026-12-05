import { describe, expect, it } from 'vitest';
import {
  generateExercises,
  noAudio,
  type AudioLookup,
  type GeneratedExercise,
} from '../generate.js';
import {
  CONTENT_RULES,
  RULE_IDS,
  endsLikeBanglaProse,
  hasStrayJoiner,
  parseTermList,
  validateContent,
  type RuleId,
  type ValidateInput,
} from '../validate.js';
import type { WordRecord } from '../word.js';
import { sense, word } from './words.js';

const AUDIO = {
  assetId: '01932000-0000-7000-8000-0000000000aa',
  url: 'https://cdn.example.test/a.mp3',
  lowQualityUrl: 'https://cdn.example.test/a.low.mp3',
};
const allAudio: AudioLookup = () => AUDIO;
const AT = '2026-12-04T00:00:00.000Z';
const TERMS = ['badword', 'খারাপশব্দ'];

const BAZAAR: readonly (readonly [string, string, string])[] = [
  ['price', 'দাম', 'মূল্য'],
  ['shop', 'দোকান', 'বিপণি'],
  ['fish', 'মাছ', 'মৎস্য'],
  ['rice', 'চাল', 'ভাত'],
  ['market', 'বাজার', 'হাট'],
  ['money', 'টাকা', 'অর্থ'],
];

/** A word that passes every `21 §9` rule. */
function cleanWord(lemma: string, g1: string, g2: string, rank: number): WordRecord {
  return word(lemma, {
    rank,
    packs: ['01'],
    gloss: [g1, g2],
    examples: [
      [`I like the ${lemma} here.`, `আমার এখানকার ${g1} পছন্দ।`],
      [`Where is the ${lemma}?`, `${g1} কোথায়?`],
    ],
    mnemonic: {
      needed: true,
      technique: 'sound_alike',
      candidates: [`${lemma} → এক ${g1}`, `${lemma} → দুই ${g1}`, `${lemma} → তিন ${g1}`],
    },
    review: { reviewedAt: AT, mnemonicPicks: [0] },
  });
}

function clean(): ValidateInput {
  const words = BAZAAR.map(([l, a, b], i) => cleanWord(l, a, b, 100 + i));
  const { items } = generateExercises(words, { audioFor: allAudio });
  return { words, exercises: items, audioFor: allAudio, forbiddenTerms: TERMS };
}

function failing(input: ValidateInput): RuleId[] {
  const { report } = validateContent(input);
  return RULE_IDS.filter((id) => report.rules[id].failures > 0);
}

function withWord(
  input: ValidateInput,
  lemma: string,
  patch: (w: WordRecord) => WordRecord,
): ValidateInput {
  return { ...input, words: input.words.map((w) => (w.lemma === lemma ? patch(w) : w)) };
}

function withItem(
  input: ValidateInput,
  type: string,
  patch: (item: GeneratedExercise) => GeneratedExercise,
): ValidateInput {
  let done = false;
  return {
    ...input,
    exercises: input.exercises.map((item) => {
      if (done || item.exercise.type !== type) return item;
      done = true;
      return patch(structuredClone(item));
    }),
  };
}

function firstSense(w: WordRecord, patch: Partial<WordRecord['senses'][number]>): WordRecord {
  const [s, ...rest] = w.senses;
  return { ...w, senses: [{ ...(s ?? sense(w.lemma)), ...patch }, ...rest] };
}

describe('CONTENT_RULES', () => {
  it('is the 21 §9 list, in order', () => {
    expect(CONTENT_RULES.map((r) => r.id)).toEqual([...RULE_IDS]);
    expect(CONTENT_RULES[0]?.text).toBe('every word has >=1 sense');
    expect(CONTENT_RULES[17]?.text).toBe(
      'exercise distractors are not valid answers in any sense of the prompt',
    );
  });

  it('passes a clean, reviewed set with audio and a term list', () => {
    const input = clean();
    expect(input.exercises.length).toBeGreaterThan(20);
    const { report, findings } = validateContent(input);
    expect(findings).toEqual([]);
    expect(report).toMatchObject({ passed: true, failures: 0, words: 6 });
  });
});

describe('each rule fails its own fixture and nothing else', () => {
  const cases: [RuleId, (input: ValidateInput) => ValidateInput][] = [
    ['word-has-sense', (i) => withWord(i, 'money', (w) => ({ ...w, senses: [] }))],
    [
      'sense-two-glosses',
      (i) => withWord(i, 'money', (w) => firstSense(w, { glossBn: ['টাকা', ' '] })),
    ],
    [
      'sense-two-examples',
      (i) =>
        withWord(i, 'money', (w) =>
          firstSense(w, { examples: [{ en: 'I have money.', bn: 'আমার টাকা আছে।' }] }),
        ),
    ],
    [
      'example-max-words',
      (i) =>
        withWord(i, 'money', (w) =>
          firstSense(w, {
            examples: [
              {
                en: 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen',
                bn: 'অনেক।',
              },
              { en: 'Money.', bn: 'টাকা।' },
            ],
          }),
        ),
    ],
    ['ipa-us', (i) => withWord(i, 'money', (w) => ({ ...w, ipaUs: ' ' }))],
    ['cefr', (i) => withWord(i, 'money', (w) => ({ ...w, cefrjLevel: null }))],
    ['pack-membership', (i) => withWord(i, 'money', (w) => ({ ...w, packs: [] }))],
    [
      'mnemonic-present',
      (i) =>
        withWord(i, 'money', (w) => ({ ...w, review: { reviewedAt: AT, mnemonicPicks: [null] } })),
    ],
    [
      'mnemonic-max-length',
      (i) =>
        withWord(i, 'money', (w) =>
          firstSense(w, {
            mnemonic: { needed: true, technique: 'story', candidates: ['ক'.repeat(161), 'খ', 'গ'] },
          }),
        ),
    ],
    [
      'mnemonic-unique',
      (i) =>
        withWord(i, 'money', (w) =>
          firstSense(w, {
            mnemonic: {
              needed: true,
              technique: 'story',
              candidates: ['price → এক দাম', 'খ', 'গ'],
            },
          }),
        ),
    ],
    ['audio-exists', (i) => ({ ...i, audioFor: (k) => (k.kind === 'word' ? AUDIO : undefined) })],
    [
      'reviewed',
      (i) =>
        withWord(i, 'money', (w) =>
          firstSense(
            { ...w, review: null },
            { mnemonic: { needed: false, technique: 'direct_map', candidates: ['মানি — টিপ।'] } },
          ),
        ),
    ],
    [
      'bangla-nfc',
      (i) => withWord(i, 'money', (w) => firstSense(w, { glossBn: ['টাকা', 'অর্থ‌'] })),
    ],
    [
      'bangla-danda',
      (i) =>
        withWord(i, 'money', (w) =>
          firstSense(w, {
            examples: [
              { en: 'I like the money here.', bn: 'আমার টাকা পছন্দ.' },
              { en: 'Where is the money?', bn: 'টাকা কোথায়?' },
            ],
          }),
        ),
    ],
    ['forbidden-terms', (i) => ({ ...i, forbiddenTerms: [] })],
    [
      'lemma-unique',
      (i) => ({
        ...i,
        words: [
          ...i.words,
          firstSense(cleanWord('money', 'টাকা', 'অর্থ', 105), {
            mnemonic: {
              needed: true,
              technique: 'story',
              candidates: ['অন্য এক', 'অন্য দুই', 'অন্য তিন'],
            },
          }),
        ],
      }),
    ],
    [
      'answer-key-sane',
      (i) =>
        withItem(i, 'mcq_text', (item) => {
          if (item.exercise.type === 'mcq_text') {
            const [a, b, ...rest] = item.exercise.options;
            if (a !== undefined && b !== undefined) {
              item.exercise.options = [a, { ...b, text: (a.text ?? '').toUpperCase() }, ...rest];
            }
          }
          return item;
        }),
    ],
    [
      'distractors-not-valid',
      (i) =>
        withItem(i, 'mcq_audio', (item) => {
          if (item.exercise.type === 'mcq_audio') {
            const target = i.words.find((w) => w.lemma === item.lemma);
            const wrong = item.exercise.options.find((o) => o.id !== item.answerKey.correct);
            // The answer's SECOND gloss shown as a distractor: right in another sense.
            if (wrong !== undefined && target !== undefined)
              wrong.textBn = target.senses[0]?.glossBn[1];
          }
          return item;
        }),
    ],
  ];

  it.each(cases)('%s', (rule, mutate) => {
    expect(failing(mutate(clean()))).toEqual([rule]);
  });
});

describe('rule details', () => {
  it('stray joiners: allowed inside a Bangla conjunct, not at an edge or beside Latin', () => {
    expect(hasStrayJoiner('র‍্যাব')).toBe(false);
    expect(hasStrayJoiner('দাম‌')).toBe(true);
    expect(hasStrayJoiner('a‍ব')).toBe(true);
    expect(hasStrayJoiner('কোনো সমস্যা নেই')).toBe(false);
  });

  it('flags a decomposed Bangla string as not NFC', () => {
    const decomposed = 'কো'; // কো written as two marks
    const input = withWord(clean(), 'money', (w) =>
      firstSense(w, { glossBn: ['টাকা', decomposed] }),
    );
    const { report } = validateContent(input);
    expect(report.rules['bangla-nfc'].sample).toEqual([
      { subject: 'money#s1', detail: 'g2:not-nfc' },
    ]);
  });

  it('flags Bangla text that holds letters from another script', () => {
    const input = withWord(clean(), 'money', (w) => firstSense(w, { glossBn: ['টাকা', 'படিয়া'] }));
    const { report } = validateContent(input);
    expect(report.rules['bangla-nfc'].sample).toEqual([
      { subject: 'money#s1', detail: 'g2:foreign-script' },
    ]);
  });

  it('Bangla prose: দাড়ি, ? or ! ends it, a period or nothing does not', () => {
    expect(endsLikeBanglaProse('আমি যাই।')).toBe(true);
    expect(endsLikeBanglaProse('কোথায়?”')).toBe(true);
    expect(endsLikeBanglaProse('দারুণ!')).toBe(true);
    expect(endsLikeBanglaProse('আমি যাই.')).toBe(false);
    expect(endsLikeBanglaProse('আমি যাই')).toBe(false);
  });

  it('also checks the BD-error note as prose', () => {
    const input = withWord(clean(), 'money', (w) =>
      firstSense(w, { bdErrorNote: 'money গোনা যায় না' }),
    );
    expect(validateContent(input).report.rules['bangla-danda'].sample).toEqual([
      { subject: 'money#s1', detail: 'note:no-danda' },
    ]);
  });

  it('forbidden terms: English whole-word, Bangla as a substring', () => {
    const english = withWord(clean(), 'money', (w) =>
      firstSense(w, {
        examples: [
          { en: 'A badword here, not badwords.', bn: 'এখানে।' },
          { en: 'Where is the money?', bn: 'টাকা কোথায়?' },
        ],
      }),
    );
    expect(validateContent(english).report.rules['forbidden-terms'].sample).toEqual([
      { subject: 'money', detail: 's1.e1:badword' },
    ]);
    const bangla = withWord(clean(), 'money', (w) =>
      firstSense(w, { glossBn: ['টাকা', 'খারাপশব্দটা'] }),
    );
    expect(validateContent(bangla).report.rules['forbidden-terms'].sample).toEqual([
      { subject: 'money', detail: 's1.g2:খারাপশব্দ' },
    ]);
    expect(
      validateContent({ ...clean(), forbiddenTerms: [] }).report.rules['forbidden-terms'].sample,
    ).toEqual([{ subject: '*', detail: 'no-term-list' }]);
    // CSQ11: the word family is English text a learner sees, so it is scanned too.
    const family = withWord(clean(), 'money', (w) => ({
      ...w,
      wordFamily: ['moneys (noun)', 'badword (adj)'],
    }));
    expect(validateContent(family).report.rules['forbidden-terms'].sample).toEqual([
      { subject: 'money', detail: 'family2:badword' },
    ]);
  });

  it('a spine word whose only pack is its band pack passes pack membership (CSQ13)', () => {
    const banded = withWord(clean(), 'money', (w) => ({ ...w, packs: ['beginner-core'] }));
    expect(validateContent(banded).report.rules['pack-membership'].failures).toBe(0);
  });

  it('answer keys: blank, duplicate ids, a key naming no option, no pairs', () => {
    const problems = (type: string, patch: (item: GeneratedExercise) => void): string[] => {
      const input = withItem(clean(), type, (item) => {
        patch(item);
        return item;
      });
      return validateContent(input)
        .findings.filter((f) => f.rule === 'answer-key-sane')
        .map((f) => f.detail);
    };
    expect(problems('type_translate_en', (i) => (i.answerKey.correct = ' '))).toEqual([
      'blank-correct',
    ]);
    expect(problems('mcq_text', (i) => (i.answerKey.correct = 'z'))).toEqual([
      'correct-not-an-option',
    ]);
    expect(problems('match_pairs', (i) => (i.answerKey.pairs = {}))).toEqual(['no-pairs']);
    expect(problems('match_pairs', (i) => (i.answerKey.pairs = { l1: 'r9' }))).toEqual([
      'pair-not-an-option',
    ]);
    expect(
      problems('tap_build', (i) => {
        if (i.exercise.type === 'tap_build') {
          const t = i.exercise.tiles[0];
          if (t !== undefined) i.exercise.tiles = [...i.exercise.tiles, { ...t }];
        }
      }),
    ).toEqual(['duplicate-id:tiles']);
    expect(problems('tap_build', (i) => (i.answerKey.correct = ['t99']))).toEqual([
      'correct-not-a-tile',
    ]);
    expect(problems('fill_blank', (i) => (i.answerKey.correct = 'nothing'))).toContain(
      'correct-not-a-chip',
    );
  });

  it('distractors: a synonym, an unknown word, the answer itself, an ambiguous pair', () => {
    const base = clean();
    const cost = cleanWord('cost', 'খরচ', 'মূল্য', 99); // shares মূল্য with price
    const details = (input: ValidateInput): string[] =>
      validateContent(input)
        .findings.filter((f) => f.rule === 'distractors-not-valid')
        .map((f) => f.detail);
    const priceMcq = (patch: (texts: string[]) => string[]) =>
      ({
        ...base,
        words: [...base.words, cost],
        exercises: base.exercises.map((item) => {
          if (item.lemma !== 'price' || item.exercise.type !== 'mcq_text') return item;
          const copy = structuredClone(item);
          if (copy.exercise.type !== 'mcq_text') return copy;
          const texts = patch(copy.exercise.options.map((o) => o.text ?? ''));
          copy.exercise.options = copy.exercise.options.map((o, k) => ({ ...o, text: texts[k] }));
          return copy;
        }),
      }) satisfies ValidateInput;
    const swapWrong = (to: string) => (texts: string[]) => {
      const k = texts.findIndex((t) => t !== 'price');
      return texts.map((t, j) => (j === k ? to : t));
    };
    expect(details(priceMcq(swapWrong('cost')))).toContain('shares-gloss:cost');
    expect(details(priceMcq(swapWrong('ghost')))).toEqual(['unknown-word:ghost']);
    expect(details(priceMcq(swapWrong('Price')))).toEqual(['is-answer:Price']);

    const pairs = withWord(base, 'shop', (w) => firstSense(w, { glossBn: ['দোকান', 'মাছ'] }));
    expect(details(pairs).some((d) => d.startsWith('ambiguous-pair:'))).toBe(true);

    const orphan = { ...base, words: base.words.filter((w) => w.lemma !== 'price') };
    expect(details(orphan)).toContain('unknown-lemma');
  });

  it('keeps at most the sample limit per rule but counts everything', () => {
    const many = Array.from({ length: 60 }, (_, i) =>
      word(`w${String(i).padStart(2, '0')}`, { packs: [] }),
    );
    const { report } = validateContent({ words: many });
    expect(report.rules['pack-membership'].failures).toBe(60);
    expect(report.rules['pack-membership'].sample).toHaveLength(50);
    expect(report.passed).toBe(false);
  });

  it('defaults to no audio and no term list', () => {
    const { report } = validateContent({ words: clean().words });
    expect(report.rules['audio-exists'].failures).toBe(18);
    expect(report.rules['forbidden-terms'].failures).toBe(1);
    expect(noAudio({ kind: 'word', lemma: 'x' })).toBeUndefined();
  });
});

describe('sense-two-examples details', () => {
  it('names an example with no en or no bn', () => {
    const input = withWord(clean(), 'money', (w) =>
      firstSense(w, {
        examples: [
          { en: ' ', bn: 'টাকা।' },
          { en: 'Money.', bn: ' ' },
        ],
      }),
    );
    expect(validateContent(input).report.rules['sense-two-examples'].sample).toEqual([
      { subject: 'money#s1', detail: 'e1:no-en' },
      { subject: 'money#s1', detail: 'e2:no-bn' },
    ]);
  });
});

describe('parseTermList', () => {
  it('reads one term per line, ignoring blanks and comments', () => {
    expect(parseTermList('# header\nfoo\r\n\n  bar  # why\n')).toEqual(['foo', 'bar']);
  });
});
