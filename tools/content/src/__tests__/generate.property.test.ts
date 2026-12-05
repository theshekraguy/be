import { Exercise, ExerciseAnswerKey } from '@boro/schemas';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { generateExercises, type AudioLookup, type GeneratedExercise } from '../generate.js';
import { serialiseJsonl } from '../io.js';
import { validateContent } from '../validate.js';
import type { ErrorPattern } from '../patterns.js';
import { allGlosses, bandOf, glossKey, wordRecordSchema, type WordRecord } from '../word.js';

/**
 * `CLAUDE.md §9` property tests for stage 7: determinism, every row valid against the
 * contract, and the `09 §5.1` distractor rules on every option an item shows.
 */

const LEMMAS = [
  'price',
  'shop',
  'fish',
  'rice',
  'market',
  'money',
  'road',
  'house',
  'bus',
  'tea',
  'book',
  'pen',
  'water',
  'train',
  'office',
  'bank',
  'school',
  'doctor',
  'ticket',
  'bag',
  'go',
  'buy',
  'sell',
  'eat',
  'cook',
  'run',
  'per kilo',
  'cheap',
  'fresh',
  'late',
];
const GLOSSES = [
  'দাম',
  'দোকান',
  'মাছ',
  'চাল',
  'বাজার',
  'টাকা',
  'রাস্তা',
  'বাড়ি',
  'বই',
  'কলম',
  'পানি',
  'কেনা',
];
const FILLER = ['I', 'see', 'the', 'a', 'my', 'today', 'is', 'here', 'we', 'like', 'and'];
const BN = ['আমি দেখি।', 'এটা এখানে।', 'আমরা পছন্দ করি।'];

/** CSQ11: forms a word family may list; sentences use them so `word_form` has gaps to make. */
const familyOf = (lemma: string): string[] => [
  `${lemma}s (noun)`,
  `${lemma}ed (verb)`,
  `${lemma}ing (verb)`,
  `${lemma}ly (adv)`,
];

const sentence = (lemma: string): fc.Arbitrary<string> =>
  fc
    .array(
      fc.oneof(
        fc.constantFrom(...FILLER),
        fc.constant(lemma),
        fc.constantFrom(`${lemma}s`, `${lemma}ed`, `${lemma}ly`),
      ),
      {
        minLength: 1,
        maxLength: 16,
      },
    )
    .chain((words) => fc.constantFrom('.', '?', '!', '').map((end) => `${words.join(' ')}${end}`));

const senseArb = (lemma: string) =>
  fc.record({
    pos: fc.constantFrom('noun' as const, 'verb' as const),
    glossBn: fc.uniqueArray(fc.constantFrom(...GLOSSES), { minLength: 1, maxLength: 2 }),
    examples: fc
      .tuple(sentence(lemma), sentence(lemma), fc.constantFrom(...BN), fc.constantFrom(...BN))
      .map(([a, b, x, y]) => [
        { en: a, bn: x },
        { en: b, bn: y },
      ]),
    collocations: fc.constant([] as string[]),
    mnemonic: fc.oneof(
      fc.constant({ needed: false, technique: 'direct_map' as const, candidates: ['টিপ।'] }),
      fc.constant({
        needed: true,
        technique: 'sound_alike' as const,
        candidates: [`${lemma} → এক`, `দুই — ${lemma.toUpperCase()}`, 'তিন'],
      }),
    ),
    bdErrorNote: fc.constant(null),
  });

const wordArb = (lemma: string): fc.Arbitrary<WordRecord> =>
  fc
    .record({
      rank: fc.option(fc.integer({ min: 80, max: 130 }), { nil: null }),
      level: fc.constantFrom('A1' as const, 'A2' as const, 'B1' as const, null),
      packs: fc.uniqueArray(fc.constantFrom('01', '02', 'beginner-core'), { maxLength: 3 }),
      family: fc.uniqueArray(fc.constantFrom(...familyOf(lemma)), { maxLength: 4 }),
      senses: fc.array(senseArb(lemma), { minLength: 1, maxLength: 2 }),
      reviewed: fc.boolean(),
      pick: fc.integer({ min: 0, max: 2 }),
    })
    .map(({ rank, level, packs, family, senses, reviewed, pick }) =>
      wordRecordSchema.parse({
        lemma,
        pos: [senses[0]?.pos ?? 'noun'],
        frequencyRank: rank,
        ngslRank: rank,
        cefrjLevel: level,
        defSimpleEn: 'a meaning',
        ipaUs: null,
        stressPattern: null,
        syllabification: null,
        source: 'spine',
        packs,
        needsDefinition: false,
        senses,
        wordFamily: family,
        review: reviewed
          ? {
              reviewedAt: '2026-12-04T00:00:00.000Z',
              mnemonicPicks: senses.map((s) => (s.mnemonic.needed ? pick : 0)),
            }
          : null,
      }),
    );

const wordsArb = fc
  .uniqueArray(fc.constantFrom(...LEMMAS), { minLength: 1, maxLength: 24 })
  .chain((lemmas) => fc.tuple(...lemmas.map(wordArb)));

const patternsArb: fc.Arbitrary<ErrorPattern[]> = fc.array(
  fc.tuple(fc.constantFrom(...LEMMAS), fc.constantFrom(...LEMMAS)).map(([a, b]) => ({
    wrongForm: `I like the ${a} here`,
    correctForm: `I like the ${b} here`,
  })),
  { maxLength: 4 },
);

/** Each run parses every row against the contract; under coverage on a shared laptop that is slow. */
const PROPERTY_TIMEOUT_MS = 120_000;

const AUDIO = {
  assetId: '01932000-0000-7000-8000-0000000000aa',
  url: 'https://cdn.example.test/a.mp3',
};
const someAudio: AudioLookup = (key) =>
  (key.kind === 'word' ? key.lemma.length : key.text.length) % 2 === 0 ? AUDIO : undefined;

/** The `09 §5.1` rules for one distractor word against the answer word and sense. */
function obeysRules(answer: WordRecord, senseIndex: number, distractor: WordRecord): boolean {
  const sense = answer.senses[senseIndex];
  if (sense === undefined) return false;
  if (distractor.lemma.toLowerCase() === answer.lemma.toLowerCase()) return false;
  if (!distractor.senses.some((s) => s.pos === sense.pos)) return false;
  if (bandOf(distractor.cefrjLevel) !== bandOf(answer.cefrjLevel)) return false;
  // An oracle of its own, not `frequencyClose`: a broken rule must not grade itself.
  const a = answer.frequencyRank;
  const d = distractor.frequencyRank;
  if ((a === null) !== (d === null)) return false;
  if (a !== null && d !== null && (d < a * 0.75 || d > a * 1.25)) return false;
  const banned = allGlosses(answer);
  return [...allGlosses(distractor)].every((g) => !banned.has(g));
}

function checkItem(item: GeneratedExercise, byLemma: Map<string, WordRecord>): void {
  const answer = byLemma.get(item.lemma);
  if (answer === undefined) throw new Error('unknown lemma');
  const ex = item.exercise;
  const key = item.answerKey;
  if (ex.type === 'mcq_text') {
    const texts = ex.options.map((o) => o.text ?? '');
    expect(new Set(texts.map((t) => t.toLowerCase())).size).toBe(texts.length);
    expect(ex.options.find((o) => o.id === key.correct)?.text).toBe(item.lemma);
    for (const t of texts.filter((t) => t !== item.lemma)) {
      expect(obeysRules(answer, item.senseIndex, byLemma.get(t) as WordRecord)).toBe(true);
    }
  }
  if (ex.type === 'mcq_audio') {
    const texts = ex.options.map((o) => glossKey(o.textBn ?? ''));
    expect(new Set(texts).size).toBe(texts.length);
    const correct = ex.options.find((o) => o.id === key.correct)?.textBn ?? '';
    expect(correct).toBe(answer.senses[item.senseIndex]?.glossBn[0]);
    const banned = allGlosses(answer);
    for (const t of texts.filter((t) => t !== glossKey(correct))) expect(banned.has(t)).toBe(false);
  }
  if (ex.type === 'fill_blank') {
    const chips = (ex.chips ?? []).map((c) => c.text);
    expect(new Set(chips.map((c) => c.toLowerCase())).size).toBe(chips.length);
    expect(chips).toContain(key.correct);
    expect(String(key.correct).toLowerCase()).toBe(item.lemma.toLowerCase());
    expect(ex.template.split('___')).toHaveLength(2);
    for (const c of chips.filter((c) => c !== key.correct)) {
      expect(obeysRules(answer, item.senseIndex, byLemma.get(c.toLowerCase()) as WordRecord)).toBe(
        true,
      );
    }
  }
  if (ex.type === 'word_form') {
    const forms = answer.wordFamily.map((f) => f.replace(/ \(\w+\)$/u, '').toLowerCase());
    expect(answer.wordFamily.length).toBeGreaterThanOrEqual(2);
    expect(ex.lemma).toBe(item.lemma);
    expect(forms).toContain(String(key.correct).toLowerCase());
    expect(ex.template.split('___')).toHaveLength(2);
    const examples = answer.senses[item.senseIndex]?.examples.map((e) => e.en) ?? [];
    expect(examples).toContain(ex.template.replace('___', String(key.correct)));
  }
  if (ex.type === 'type_translate_en') {
    const alternates = key.alternates.map(String);
    expect(alternates).not.toContain(item.lemma);
    expect(new Set(alternates).size).toBe(alternates.length);
  }
  if (ex.type === 'match_pairs') {
    const pairs = key.pairs ?? {};
    expect(Object.keys(pairs)).toHaveLength(ex.left.length);
    expect(new Set(Object.values(pairs)).size).toBe(ex.right.length);
    for (const left of ex.left) {
      const gloss = glossKey(ex.right.find((r) => r.id === pairs[left.id])?.textBn ?? '');
      // Right for its own word, and for no other word on the board.
      expect(allGlosses(byLemma.get(left.text ?? '') as WordRecord).has(gloss)).toBe(true);
      for (const other of ex.left.filter((o) => o !== left)) {
        expect(allGlosses(byLemma.get(other.text ?? '') as WordRecord).has(gloss)).toBe(false);
      }
    }
  }
  if (ex.type === 'tap_build') {
    expect(new Set(ex.tiles.map((t) => t.id)).size).toBe(ex.tiles.length);
    const text = new Map(ex.tiles.map((t) => [t.id, t.text]));
    const spell = (ids: readonly string[]): string => ids.map((id) => text.get(id)).join(' ');
    const correct = key.correct as string[];
    expect(new Set(correct).size).toBe(ex.tiles.length);
    for (const alt of key.alternates) expect(spell(alt as string[])).toBe(spell(correct));
    expect(ex.tiles.map((t) => t.text).join(' ')).not.toBe(spell(correct));
  }
  if (ex.type === 'error_correct' && key.span !== undefined) {
    expect(key.span.end).toBeGreaterThan(key.span.start);
    expect(key.span.end).toBeLessThanOrEqual(ex.sentence.length);
  }
}

describe('generateExercises — properties', () => {
  it(
    'is deterministic and independent of input order',
    () => {
      fc.assert(
        fc.property(wordsArb, patternsArb, (words, patterns) => {
          const opts = { errorPatterns: patterns, audioFor: someAudio };
          const a = generateExercises(words, opts);
          const b = generateExercises([...words].reverse(), opts);
          expect(serialiseJsonl(b.items)).toBe(serialiseJsonl(a.items));
          expect(JSON.stringify(b.report)).toBe(JSON.stringify(a.report));
        }),
        { numRuns: 40 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );

  it(
    'every row validates against @boro/schemas and obeys the distractor rules',
    () => {
      fc.assert(
        fc.property(wordsArb, patternsArb, (words, patterns) => {
          const { items } = generateExercises(words, {
            errorPatterns: patterns,
            audioFor: someAudio,
          });
          const byLemma = new Map(words.map((w) => [w.lemma, w]));
          for (const item of items) {
            expect(Exercise.safeParse(item.exercise).success).toBe(true);
            expect(ExerciseAnswerKey.safeParse(item.answerKey).success).toBe(true);
            checkItem(item, byLemma);
          }
        }),
        { numRuns: 100 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );

  it(
    '08-validate finds nothing wrong with any key or distractor the generator writes',
    () => {
      fc.assert(
        fc.property(wordsArb, patternsArb, (words, patterns) => {
          const { items } = generateExercises(words, {
            errorPatterns: patterns,
            audioFor: someAudio,
          });
          const { findings } = validateContent({ words, exercises: items });
          const exerciseRules = findings.filter(
            (f) => f.rule === 'answer-key-sane' || f.rule === 'distractors-not-valid',
          );
          expect(exerciseRules).toEqual([]);
        }),
        { numRuns: 60 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );
});
