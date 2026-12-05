import { Exercise, ExerciseAnswerKey } from '@boro/schemas';
import { describe, expect, it } from 'vitest';
import { GENERATOR_VERSION } from '../constants.js';
import { buildIndex, frequencyClose, pickDistractors } from '../distractors.js';
import {
  exerciseSlug,
  generateExercises,
  generatedExerciseSchema,
  senseId,
  tileTexts,
  type AudioLookup,
  type GeneratedExercise,
} from '../generate.js';
import { serialiseJsonl } from '../io.js';
import type { ErrorPattern } from '../patterns.js';
import { seededRng } from '../seeded.js';
import { bazaar, sense, word } from './words.js';

const AUDIO = {
  assetId: '01932000-0000-7000-8000-0000000000aa',
  url: 'https://cdn.example.test/a.mp3',
  lowQualityUrl: 'https://cdn.example.test/a.low.mp3',
};
const allAudio: AudioLookup = () => AUDIO;

function only(items: readonly GeneratedExercise[], lemma: string, type: string): GeneratedExercise {
  const found = items.filter((i) => i.lemma === lemma && i.exercise.type === type);
  expect(found).toHaveLength(1);
  return found[0] as GeneratedExercise;
}

function optionTexts(item: GeneratedExercise): string[] {
  const ex = item.exercise;
  if (ex.type === 'mcq_text') return ex.options.map((o) => o.text ?? '');
  if (ex.type === 'mcq_audio') return ex.options.map((o) => o.textBn ?? '');
  if (ex.type === 'fill_blank') return (ex.chips ?? []).map((c) => c.text);
  throw new Error(`no options on ${ex.type}`);
}

function correctText(item: GeneratedExercise): string {
  const ex = item.exercise;
  const id = item.answerKey.correct;
  if (ex.type === 'mcq_text') return ex.options.find((o) => o.id === id)?.text ?? '';
  if (ex.type === 'mcq_audio') return ex.options.find((o) => o.id === id)?.textBn ?? '';
  return String(id);
}

describe('generateExercises — mcq_text', () => {
  it('asks for the English of the gloss, with the word and three §5.1 distractors', () => {
    const { items } = generateExercises(bazaar());
    const item = only(items, 'price', 'mcq_text');
    const ex = item.exercise;
    if (ex.type !== 'mcq_text') throw new Error('type');
    expect(ex.prompt.bn).toContain('দাম');
    expect(ex.prompt.en).toContain('দাম');
    expect(ex.options).toHaveLength(4);
    expect(correctText(item)).toBe('price');
    const distractors = optionTexts(item).filter((t) => t !== 'price');
    // cost shares দাম; house is too rare; buy is a verb; budget is B1.
    for (const banned of ['cost', 'house', 'buy', 'budget'])
      expect(distractors).not.toContain(banned);
    expect(new Set(optionTexts(item)).size).toBe(4);
  });

  it('prefers a word from the same pack, and a known BD confusion before that', () => {
    const words = bazaar();
    const index = buildIndex(words, []);
    const price = words[0];
    if (price === undefined) throw new Error('fixture');
    const picked = pickDistractors(index, price, price.senses[0]!, seededRng('x'), 3, false);
    expect(picked?.map((d) => d.tier)).toEqual([1, 1, 1]);

    const confused: ErrorPattern[] = [
      { wrongForm: 'What is the money?', correctForm: 'What is the price?' },
    ];
    const withBd = buildIndex(words, confused);
    const again = pickDistractors(withBd, price, price.senses[0]!, seededRng('x'), 3, false);
    expect(again?.[0]).toMatchObject({ tier: 0, word: { lemma: 'money' } });
  });

  it('does not count a shared band pack as a shared theme (CSQ13)', () => {
    const words = bazaar().map((w) =>
      w.packs.includes('01') ? w : { ...w, packs: [...w.packs, 'beginner-core'] },
    );
    const price = words[0];
    if (price === undefined) throw new Error('fixture');
    const withBand = { ...price, packs: ['beginner-core'] };
    const index = buildIndex([withBand, ...words.slice(1)], []);
    const picked = pickDistractors(index, withBand, withBand.senses[0]!, seededRng('x'), 3, false);
    expect(picked?.map((d) => d.tier)).toEqual([2, 2, 2]);
  });

  it('skips when fewer than three words qualify', () => {
    const { items, report } = generateExercises([word('alpha'), word('beta'), word('gamma')]);
    expect(items.filter((i) => i.exercise.type === 'mcq_text')).toHaveLength(0);
    expect(report.skipped.mcq_text).toEqual({ 'insufficient-distractors': 3 });
  });

  it('matches an unranked word only against other unranked words', () => {
    expect(frequencyClose(null, null)).toBe(true);
    expect(frequencyClose(null, 10)).toBe(false);
    expect(frequencyClose(100, 125)).toBe(true);
    expect(frequencyClose(100, 126)).toBe(false);
    expect(frequencyClose(100, 75)).toBe(true);
  });
});

describe('generateExercises — audio types', () => {
  it('skips mcq_audio and dictation without audio, and never fakes it', () => {
    const { items, report } = generateExercises(bazaar());
    expect(
      items.some((i) => i.exercise.type === 'mcq_audio' || i.exercise.type === 'dictation'),
    ).toBe(false);
    expect(report.skipped.mcq_audio).toEqual({ 'no-audio': 11 });
    expect(report.skipped.dictation).toEqual({ 'no-audio': 11 });
  });

  it('builds both once an audio asset exists', () => {
    const { items } = generateExercises(bazaar(), { audioFor: allAudio });
    const mcq = only(items, 'price', 'mcq_audio');
    expect(correctText(mcq)).toBe('দাম');
    expect(new Set(optionTexts(mcq)).size).toBe(4);
    expect(optionTexts(mcq)).not.toContain('মূল্য');
    const dictation = only(items, 'price', 'dictation');
    expect(dictation.answerKey.correct).toBe('The price of rice is high.');
    if (dictation.exercise.type !== 'dictation') throw new Error('type');
    expect(dictation.exercise.maxReplays).toBe(3);
  });

  it('dictation uses the first example that has audio', () => {
    const second: AudioLookup = (key) =>
      key.kind === 'example' && key.text.startsWith('What') ? AUDIO : undefined;
    const { items } = generateExercises(bazaar(), { audioFor: second });
    expect(only(items, 'price', 'dictation').answerKey.correct).toBe('What is the price today?');
  });
});

describe('generateExercises — match_pairs', () => {
  it('pairs five words of one pack, glosses unambiguous', () => {
    const { items } = generateExercises(bazaar());
    const item = only(items, 'price', 'match_pairs');
    const ex = item.exercise;
    if (ex.type !== 'match_pairs') throw new Error('type');
    expect(ex.left.map((l) => l.text).sort()).toEqual(['fish', 'market', 'price', 'rice', 'shop']);
    const pairs = item.answerKey.pairs ?? {};
    const priceLeft = ex.left.find((l) => l.text === 'price')?.id ?? '';
    expect(ex.right.find((r) => r.id === pairs[priceLeft])?.textBn).toBe('দাম');
    expect(item.answerKey.correct).toEqual([]);
  });

  it('skips a word in no pack, and a pack too small', () => {
    const { report } = generateExercises(bazaar());
    expect(report.skipped.match_pairs).toEqual({ 'no-pack': 6 });
    const small = generateExercises([word('a1', { packs: ['09'] }), word('b1', { packs: ['09'] })]);
    expect(small.report.skipped.match_pairs).toEqual({ 'insufficient-pack-partners': 2 });
  });

  it('never pairs two words that share a gloss', () => {
    const words = [...bazaar().map((w) => ({ ...w, packs: ['01'] }))];
    const { items } = generateExercises(words);
    for (const item of items.filter((i) => i.exercise.type === 'match_pairs')) {
      const ex = item.exercise;
      if (ex.type !== 'match_pairs') continue;
      const lemmas = ex.left.map((l) => l.text);
      expect(lemmas.includes('price') && lemmas.includes('cost')).toBe(false);
    }
  });
});

describe('generateExercises — tap_build', () => {
  it('tiles an example, ids in display order, answer spells the sentence', () => {
    const { items } = generateExercises(bazaar());
    const item = only(items, 'price', 'tap_build');
    const ex = item.exercise;
    if (ex.type !== 'tap_build') throw new Error('type');
    expect(ex.sourceText).toBe('চালের দাম বেশি।');
    expect(ex.tiles.map((t) => t.id)).toEqual(ex.tiles.map((_, i) => `t${i + 1}`));
    const byId = new Map(ex.tiles.map((t) => [t.id, t.text]));
    const correct = item.answerKey.correct as string[];
    expect(correct.map((id) => byId.get(id))).toEqual(tileTexts('The price of rice is high.'));
    expect(ex.tiles.map((t) => t.text)).not.toEqual(correct.map((id) => byId.get(id)));
  });

  it('lists the other orders a repeated word allows', () => {
    const w = word('book', {
      examples: [
        ['I want the book and the pen.', 'বই আর কলম চাই।'],
        ['A book.', 'একটা বই।'],
      ],
    });
    const item = only(generateExercises([w]).items, 'book', 'tap_build');
    expect(item.answerKey.alternates).toHaveLength(1);
  });

  it('skips sentences that are too long, too short or too repetitive', () => {
    const long = Array.from({ length: 15 }, (_, i) => `w${i}`).join(' ');
    const w = word('book', {
      examples: [
        [long, 'লম্বা।'],
        ['the the the the the book', 'অনেক।'],
      ],
    });
    expect(generateExercises([w]).report.skipped.tap_build).toEqual({ 'no-buildable-example': 1 });
    const tiny = word('go', {
      examples: [
        ['Go!', 'যাও।'],
        ['go go', 'যাও যাও।'],
      ],
    });
    expect(generateExercises([tiny]).report.skipped.tap_build).toEqual({
      'no-buildable-example': 1,
    });
  });

  it('drops only the sentence-final mark', () => {
    expect(tileTexts('Yes, I can.')).toEqual(['Yes,', 'I', 'can']);
    expect(tileTexts('Is it far ?')).toEqual(['Is', 'it', 'far']);
  });
});

describe('generateExercises — type_translate_en', () => {
  it('accepts every word that shares the gloss', () => {
    const { items } = generateExercises(bazaar());
    const item = only(items, 'price', 'type_translate_en');
    if (item.exercise.type !== 'type_translate_en') throw new Error('type');
    expect(item.exercise.sourceBn).toBe('দাম');
    expect(item.answerKey).toMatchObject({ correct: 'price', alternates: ['cost'] });
  });

  it('adds family forms of the same part of speech, never the word itself (CSQ11)', () => {
    const words = bazaar();
    words[0] = word('price', {
      rank: 100,
      gloss: ['দাম'],
      family: ['prices (noun)', 'priced (verb)', 'PRICE (noun)', 'cost (noun)', 'bad entry'],
    });
    const item = only(generateExercises(words).items, 'price', 'type_translate_en');
    expect(item.answerKey.alternates).toEqual(['cost', 'prices']);
  });
});

describe('generateExercises — fill_blank', () => {
  it('blanks the word once and offers it among three distractor chips', () => {
    const { items } = generateExercises(bazaar());
    const item = only(items, 'price', 'fill_blank');
    const ex = item.exercise;
    if (ex.type !== 'fill_blank') throw new Error('type');
    expect(ex.template).toBe('The ___ of rice is high.');
    expect(item.answerKey.correct).toBe('price');
    expect(optionTexts(item)).toContain('price');
    expect(new Set(optionTexts(item)).size).toBe(4);
    expect(optionTexts(item)).not.toContain('cost');
  });

  it('matches the case of a sentence-initial word in every chip', () => {
    const words = bazaar();
    words[0] = word('price', {
      rank: 100,
      packs: ['01'],
      gloss: ['দাম'],
      examples: [
        ['Price matters here.', 'দাম জরুরি।'],
        ['No.', 'না।'],
      ],
    });
    const item = only(generateExercises(words).items, 'price', 'fill_blank');
    for (const chip of optionTexts(item)) expect(chip.charAt(0)).toBe(chip.charAt(0).toUpperCase());
    expect(item.answerKey.correct).toBe('Price');
  });

  it('skips when the lemma is absent, inflected or repeated', () => {
    const w = word('go', {
      examples: [
        ['She went home.', 'সে বাড়ি গেল।'],
        ['Go, go, go!', 'যাও!'],
      ],
    });
    expect(generateExercises([w]).report.skipped.fill_blank).toEqual({ 'lemma-not-in-example': 1 });
  });

  it('skips when the blank has no distractors', () => {
    const { report } = generateExercises([word('alpha')]);
    expect(report.skipped.fill_blank).toEqual({ 'insufficient-distractors': 1 });
  });
});

describe('generateExercises — word_form', () => {
  const decide = (examples: readonly (readonly [string, string])[], family?: string[]) =>
    word('decide', {
      pos: 'verb',
      family: family ?? ['decides (verb)', 'decided (verb)', 'deciding (verb)', 'decision (noun)'],
      examples,
    });

  it('blanks a family form in an example and shows the headword (CSQ11)', () => {
    const w = decide([
      ['We decide today.', 'আমরা আজ ঠিক করি।'],
      ['She decided to stay home.', 'সে বাড়িতে থাকার সিদ্ধান্ত নিল।'],
    ]);
    const item = only(generateExercises([w]).items, 'decide', 'word_form');
    const ex = item.exercise;
    if (ex.type !== 'word_form') throw new Error('type');
    expect(ex.template).toBe('She ___ to stay home.');
    expect(ex.lemma).toBe('decide');
    expect(ex.prompt.bn.length).toBeGreaterThan(0);
    expect(item.answerKey).toMatchObject({ correct: 'decided', alternates: [] });
  });

  it('keeps the sentence case and prefers the longest form', () => {
    const w = decide([
      ['Deciding is hard.', 'ঠিক করা কঠিন।'],
      ['No.', 'না।'],
    ]);
    const item = only(generateExercises([w]).items, 'decide', 'word_form');
    if (item.exercise.type !== 'word_form') throw new Error('type');
    expect(item.exercise.template).toBe('___ is hard.');
    expect(item.answerKey.correct).toBe('Deciding');
  });

  it('skips with fewer than two other forms — the headword itself does not count', () => {
    const one = decide(
      [
        ['She decided.', 'সে ঠিক করল।'],
        ['No.', 'না।'],
      ],
      ['decided (verb)', 'Decide (verb)'],
    );
    expect(generateExercises([one]).report.skipped.word_form).toEqual({ 'no-word-family': 1 });
    expect(generateExercises(bazaar()).report.skipped.word_form).toEqual({ 'no-word-family': 11 });
  });

  it('skips when no example holds a family form exactly once', () => {
    const w = decide([
      ['We decide today.', 'আমরা আজ ঠিক করি।'],
      ['He decided, then decided again.', 'সে আবার ঠিক করল।'],
    ]);
    expect(generateExercises([w]).report.skipped.word_form).toEqual({
      'no-family-form-in-example': 1,
    });
  });
});

describe('generateExercises — error_correct', () => {
  const patterns: ErrorPattern[] = [
    { wrongForm: 'Did you went there?', correctForm: 'Did you go there?', frequencyRank: 5 },
    { wrongForm: 'I am student', correctForm: 'I am a student', frequencyRank: 1 },
    { wrongForm: 'I went to the Dhaka', correctForm: 'I went to Dhaka' },
    {
      wrongForm: 'He suggested me to go',
      correctForm: 'He advised me to go / He told me to go / They said go',
      frequencyRank: 9,
    },
  ];

  it('drills a pattern involving the word, with the span of the mistake', () => {
    const { items } = generateExercises([word('go'), word('student')], { errorPatterns: patterns });
    const go = only(items, 'go', 'error_correct');
    if (go.exercise.type !== 'error_correct') throw new Error('type');
    expect(go.exercise.sentence).toBe('Did you went there?');
    expect(go.answerKey).toMatchObject({ correct: 'go', span: { start: 8, end: 12 } });
  });

  it('widens an insertion to the next word so the span can be tapped', () => {
    const { items } = generateExercises([word('student')], { errorPatterns: patterns });
    const item = only(items, 'student', 'error_correct');
    expect(item.answerKey).toMatchObject({ correct: 'a student', span: { start: 5, end: 12 } });
  });

  it('widens a deletion the same way', () => {
    const { items } = generateExercises([word('dhaka')], { errorPatterns: patterns });
    expect(only(items, 'dhaka', 'error_correct').answerKey).toMatchObject({
      correct: 'Dhaka',
      span: { start: 10, end: 19 },
    });
  });

  it('keeps an alternative correction that differs only inside the span', () => {
    const { items } = generateExercises([word('suggested', { pos: 'verb' })], {
      errorPatterns: patterns,
    });
    expect(only(items, 'suggested', 'error_correct').answerKey).toMatchObject({
      correct: 'advised',
      alternates: ['told'],
    });
  });

  it('gives only the first sense an item, and skips a word no pattern involves', () => {
    const two = word('go', { senses: [sense('go'), sense('go', { gloss: ['চলা'] })] });
    const { report } = generateExercises([two, word('tea')], { errorPatterns: patterns });
    expect(report.skipped.error_correct).toEqual({ 'no-error-pattern': 1, 'not-first-sense': 1 });
  });
});

describe('generateExercises — mnemonic_recall', () => {
  const picked = { reviewedAt: '2026-12-04T00:00:00.000Z', mnemonicPicks: [1] };

  it('uses the reviewer-picked candidate, with the English word masked', () => {
    const w = word('concise', {
      mnemonic: {
        needed: true,
        technique: 'sound_alike',
        candidates: ['এক', 'Concise → কন-সাইজ → কম সাইজ — ছোট করে বলা', 'তিন'],
      },
      review: picked,
    });
    const item = only(generateExercises([w]).items, 'concise', 'mnemonic_recall');
    if (item.exercise.type !== 'mnemonic_recall') throw new Error('type');
    expect(item.exercise.mnemonicText).toBe('___ → কন-সাইজ → কম সাইজ — ছোট করে বলা');
    expect(item.answerKey.correct).toBe('concise');
  });

  it('skips an unreviewed word and a direct_map tip', () => {
    const tip = word('bus', {
      mnemonic: { needed: false, technique: 'direct_map', candidates: ['বাস — একই।'] },
      review: { reviewedAt: '2026-12-04T00:00:00.000Z', mnemonicPicks: [0] },
    });
    const { report } = generateExercises([word('tea'), tip]);
    expect(report.skipped.mnemonic_recall).toEqual({ 'mnemonic-not-picked': 1, 'direct-map': 1 });
  });
});

describe('generateExercises — rows and report', () => {
  it('writes draft rows that parse against @boro/schemas, with stable ids', () => {
    const { items } = generateExercises(bazaar());
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(Exercise.safeParse(item.exercise).success).toBe(true);
      expect(ExerciseAnswerKey.safeParse(item.answerKey).success).toBe(true);
      expect(item.status).toBe('draft');
      expect(item.generatorVersion).toBe(GENERATOR_VERSION);
      expect(item.exercise.slug).toBe(
        exerciseSlug(item.lemma, item.senseIndex, item.exercise.type as 'mcq_text'),
      );
      expect(item.exercise.wordSenseId).toBe(senseId(item.lemma, item.senseIndex));
    }
    expect(new Set(items.map((i) => i.exercise.id)).size).toBe(items.length);
  });

  it('counts every type for every sense, generated or skipped', () => {
    const { report } = generateExercises(bazaar());
    const skipped = Object.values(report.skipped)
      .flatMap((r) => Object.values(r))
      .reduce((a, b) => a + (b ?? 0), 0);
    const made = Object.values(report.generated).reduce((a, b) => a + b, 0);
    expect(made).toBe(report.items);
    expect(made + skipped).toBe(report.senses * 10);
    expect(report.semanticCloseUnchecked).toBe(
      report.generated.mcq_text + report.generated.mcq_audio + report.generated.fill_blank,
    );
  });

  it('spot-checks every rate-1 type and a stable sample of the rest', () => {
    const run = generateExercises(bazaar(), { audioFor: allAudio });
    const again = generateExercises(bazaar(), { audioFor: allAudio });
    expect(run.items.map((i) => i.spotCheck)).toEqual(again.items.map((i) => i.spotCheck));
    expect(run.items.filter((i) => i.exercise.type === 'tap_build').every((i) => i.spotCheck)).toBe(
      true,
    );
    expect(run.report.spotCheck).toBe(run.items.filter((i) => i.spotCheck).length);
  });

  it('is byte-identical whatever the input order', () => {
    const a = serialiseJsonl(generateExercises(bazaar()).items);
    const b = serialiseJsonl(generateExercises([...bazaar()].reverse()).items);
    expect(b).toBe(a);
  });

  it('refuses a duplicate lemma and a slug collision', () => {
    expect(() => generateExercises([word('tea'), word('tea')])).toThrow(/duplicate lemma/);
    expect(() => generateExercises([word('per kilo'), word('per-kilo')])).toThrow(/slug collision/);
  });

  it('the row schema refuses a non-v0.1 type, a mismatched key and a mismatched slug', () => {
    const row = only(generateExercises(bazaar()).items, 'price', 'type_translate_en');
    const bad = (patch: (r: GeneratedExercise) => unknown): boolean =>
      generatedExerciseSchema.safeParse(patch(structuredClone(row))).success;
    expect(bad((r) => r)).toBe(true);
    expect(bad((r) => ({ ...r, slug: 'other' }))).toBe(false);
    expect(bad((r) => ({ ...r, answerKey: { ...r.answerKey, type: 'mcq_text' } }))).toBe(false);
    expect(
      bad((r) => ({
        ...r,
        exercise: { ...r.exercise, type: 'type_translate_bn', sourceEn: 'price' },
        answerKey: { ...r.answerKey, type: 'type_translate_bn' },
      })),
    ).toBe(false);
  });
});
