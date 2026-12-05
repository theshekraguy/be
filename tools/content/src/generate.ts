import {
  Exercise,
  ExerciseAnswerKey,
  MVP_EXERCISE_TYPES,
  type MediaRef,
  type MvpExerciseType,
} from '@boro/schemas';
import { z } from 'zod';
import {
  ANSWER_KEY_MAX_ALTERNATES,
  BLANK,
  EXERCISE_SKILL,
  GENERATOR_VERSION,
  MATCH_PAIRS_COUNT,
  MCQ_DISTRACTOR_COUNT,
  SPOT_CHECK_RATE,
  TAP_BUILD_MAX_ALTERNATES,
  TAP_BUILD_MAX_TILES,
  TAP_BUILD_MIN_TILES,
  WORD_FORM_MIN_FAMILY,
} from './constants.js';
import { buildIndex, disjoint, pickDistractors, type WordIndex } from './distractors.js';
import { parseFamilyEntry, type SensePos } from './enrich.js';
import { corrections, errorSpan, lemmaPattern, type ErrorPattern } from './patterns.js';
import { PROMPTS } from './prompts.js';
import { contentUuid, inSample, seededRng, shuffled, type Rng } from './seeded.js';
import { compareLemmas } from './text.js';
import { allGlosses, glossKey, type WordRecord, type WordSense } from './word.js';

/**
 * Stage 7 (`09 §5`, `21 §3`): deterministic exercise generation for the ten v0.1 types
 * (`20 §6.1`). Pure: the word set, the error corpus and an audio lookup go in; items and
 * a report come out. No AI, no clock, no `Math.random` — the same input gives
 * byte-identical output. Every item is a `draft` (I6); `§5.2` marks which a human
 * spot-checks.
 *
 * Generators work per sense (`09 §3` step 5: "from an approved word + sense +
 * examples"), at most one item per type per sense. A type the input cannot support is
 * skipped with a counted reason — audio is never faked.
 */

export type MediaRefValue = z.infer<typeof MediaRef>;

/** What audio a generator can ask for. `06-audio` (T-015) will answer; today nothing does. */
export type AudioKey =
  | { readonly kind: 'word'; readonly lemma: string }
  | { readonly kind: 'example'; readonly text: string };
export type AudioLookup = (key: AudioKey) => MediaRefValue | undefined;

export const noAudio: AudioLookup = () => undefined;

export const SKIP_REASONS = [
  /** `mcq_audio`, `dictation`: no audio asset (T-015 not built). */
  'no-audio',
  /** Fewer than three words pass `09 §5.1`. */
  'insufficient-distractors',
  /** `match_pairs`: the word is in no pack. */
  'no-pack',
  /** `match_pairs`: no pack has four other words with unambiguous glosses. */
  'insufficient-pack-partners',
  /** `tap_build`: no example has 2–14 tiles with at most three equivalent orders. */
  'no-buildable-example',
  /** `fill_blank`: no example contains the lemma exactly once, as written. */
  'lemma-not-in-example',
  /** `word_form`: the word family has fewer than two other forms (`09 §5`). */
  'no-word-family',
  /** `word_form`: no example contains one of the family's forms exactly once. */
  'no-family-form-in-example',
  /** `error_correct`: no `13 §5` pattern involves this word. */
  'no-error-pattern',
  /** `error_correct`: patterns are per word, so only the first sense gets one. */
  'not-first-sense',
  /** `mnemonic_recall`: no reviewer has picked a mnemonic (D12: authored only). */
  'mnemonic-not-picked',
  /** `mnemonic_recall`: a `direct_map` tip is a pronunciation note, not a recall cue. */
  'direct-map',
] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

/** One generated row of `exercises.jsonl`, validated against THE contract. */
export const generatedExerciseSchema = z
  .object({
    slug: z.string().min(1),
    lemma: z.string().min(1),
    senseIndex: z.number().int().min(0),
    generatorVersion: z.string().min(1),
    status: z.literal('draft'),
    spotCheck: z.boolean(),
    exercise: Exercise,
    answerKey: ExerciseAnswerKey,
  })
  .superRefine((row, ctx) => {
    if (!(MVP_EXERCISE_TYPES as readonly string[]).includes(row.exercise.type)) {
      ctx.addIssue({ code: 'custom', path: ['exercise', 'type'], message: 'not a v0.1 type' });
    }
    if (row.answerKey.exerciseId !== row.exercise.id || row.answerKey.type !== row.exercise.type) {
      ctx.addIssue({ code: 'custom', path: ['answerKey'], message: 'does not match exercise' });
    }
    if (row.exercise.slug !== row.slug) {
      ctx.addIssue({ code: 'custom', path: ['exercise', 'slug'], message: 'does not match' });
    }
  });
export type GeneratedExercise = z.infer<typeof generatedExerciseSchema>;

interface GenInput {
  readonly word: WordRecord;
  readonly sense: WordSense;
  readonly senseIndex: number;
  readonly rng: Rng;
  readonly index: WordIndex;
  readonly patterns: readonly ErrorPattern[];
  readonly audioFor: AudioLookup;
}

interface Draft {
  /** The type-specific payload fields. */
  readonly fields: Record<string, unknown>;
  readonly key: {
    readonly correct: string | string[];
    readonly alternates?: (string | string[])[];
    readonly pairs?: Record<string, string>;
    readonly span?: { readonly start: number; readonly end: number };
  };
}

type Generator = (input: GenInput) => Draft | SkipReason;

const LETTERS = ['a', 'b', 'c', 'd', 'e', 'f'];

function letter(i: number): string {
  return LETTERS[i] ?? `o${i + 1}`;
}

function primaryGloss(sense: WordSense): string {
  return sense.glossBn[0] ?? '';
}

/** `09 §5` `mcq_text`: the Bangla gloss → pick the English word among 3 distractors. */
const genMcqText: Generator = ({ word, sense, rng, index }) => {
  const ds = pickDistractors(index, word, sense, rng, MCQ_DISTRACTOR_COUNT, false);
  if (ds === null) return 'insufficient-distractors';
  const order = shuffled([word.lemma, ...ds.map((d) => d.word.lemma)], rng);
  return {
    fields: {
      prompt: PROMPTS.mcqText(primaryGloss(sense)),
      options: order.map((text, i) => ({ id: letter(i), text })),
    },
    key: { correct: letter(order.indexOf(word.lemma)) },
  };
};

/** `mcq_audio`: hear the word → pick its meaning. The options show glosses, so they are distinct. */
const genMcqAudio: Generator = ({ word, sense, rng, index, audioFor }) => {
  const audio = audioFor({ kind: 'word', lemma: word.lemma });
  if (audio === undefined) return 'no-audio';
  const ds = pickDistractors(index, word, sense, rng, MCQ_DISTRACTOR_COUNT, true);
  if (ds === null) return 'insufficient-distractors';
  const answer = primaryGloss(sense);
  const order = shuffled([answer, ...ds.map((d) => primaryGloss(d.sense))], rng);
  return {
    fields: {
      prompt: PROMPTS.mcqAudio,
      audio,
      options: order.map((textBn, i) => ({ id: letter(i), textBn })),
    },
    key: { correct: letter(order.indexOf(answer)) },
  };
};

/**
 * `match_pairs`: "5 pairs from the same pack" (`09 §5`). Every word's glosses, across all
 * senses, must be disjoint from every other's — otherwise two pairings would both be right.
 */
const genMatchPairs: Generator = ({ word, sense, rng, index }) => {
  if (word.packs.length === 0) return 'no-pack';
  for (const pack of [...word.packs].sort(compareLemmas)) {
    const taken = new Set(allGlosses(word));
    const partners: WordRecord[] = [];
    const candidates = index.records.filter((w) => w.packs.includes(pack) && w !== word);
    for (const candidate of shuffled(candidates, rng)) {
      if (partners.length === MATCH_PAIRS_COUNT - 1) break;
      if (candidate.lemma.toLowerCase() === word.lemma.toLowerCase()) continue;
      const glosses = allGlosses(candidate);
      if (!disjoint(taken, glosses)) continue;
      for (const g of glosses) taken.add(g);
      partners.push(candidate);
    }
    if (partners.length < MATCH_PAIRS_COUNT - 1) continue;
    const rows = [
      { en: word.lemma, bn: primaryGloss(sense) },
      ...partners.map((p) => ({ en: p.lemma, bn: primaryGloss(p.senses[0] as WordSense) })),
    ];
    const left = shuffled(rows, rng);
    const right = shuffled(rows, rng);
    const pairs: Record<string, string> = {};
    left.forEach((row, i) => {
      pairs[`l${i + 1}`] = `r${right.indexOf(row) + 1}`;
    });
    return {
      fields: {
        prompt: PROMPTS.matchPairs,
        left: left.map((row, i) => ({ id: `l${i + 1}`, text: row.en })),
        right: right.map((row, i) => ({ id: `r${i + 1}`, textBn: row.bn })),
      },
      key: { correct: [], pairs },
    };
  }
  return 'insufficient-pack-partners';
};

/** Tiles of an English sentence: whitespace tokens, the sentence-final mark dropped. */
export function tileTexts(sentence: string): string[] {
  const parts = sentence.trim().split(/\s+/);
  const last = parts.length - 1;
  const stripped = (parts[last] ?? '').replace(/[.!?]+$/u, '');
  if (stripped.length === 0) parts.pop();
  else parts[last] = stripped;
  return parts.filter((p) => p.length > 0);
}

/**
 * Every id order that spells the same text sequence — tiles with equal text are
 * interchangeable. Stops once there are more than the key may carry, so a sentence of
 * repeated words cannot blow up factorially.
 */
function equivalentOrders(texts: readonly string[], idOf: readonly string[]): string[][] {
  const out: string[][] = [];
  const walk = (pos: number, used: ReadonlySet<number>, acc: readonly string[]): void => {
    if (out.length > TAP_BUILD_MAX_ALTERNATES + 1) return;
    if (pos === texts.length) {
      out.push([...acc]);
      return;
    }
    texts.forEach((text, j) => {
      if (text !== texts[pos] || used.has(j)) return;
      walk(pos + 1, new Set([...used, j]), [...acc, idOf[j] ?? '']);
    });
  };
  walk(0, new Set(), []);
  return out;
}

/** A display order whose text differs from the sentence, or null if every rotation matches. */
function unsolvedOrder(texts: readonly string[], rng: Rng): number[] | null {
  let display = shuffled(
    texts.map((_, i) => i),
    rng,
  );
  for (let turn = 0; turn < texts.length; turn += 1) {
    if (!display.every((pos, i) => texts[pos] === texts[i])) return display;
    display = [...display.slice(1), ...display.slice(0, 1)];
  }
  return null;
}

/**
 * `tap_build`: the first example whose tiles fit `2–14` and whose repeated words leave
 * at most three alternate orders (`07 §3.2`). Tile ids follow the shuffled display order,
 * so an id never leaks the answer. No distractor tiles: no doc says where they come from.
 * TODO(spec): distractor tiles.
 */
const genTapBuild: Generator = ({ sense, rng }) => {
  for (const example of sense.examples) {
    const texts = tileTexts(example.en);
    if (texts.length < TAP_BUILD_MIN_TILES || texts.length > TAP_BUILD_MAX_TILES) continue;
    const display = unsolvedOrder(texts, rng);
    if (display === null) continue;
    const idOf = texts.map((_, i) => `t${display.indexOf(i) + 1}`);
    const orders = equivalentOrders(texts, idOf);
    if (orders.length - 1 > TAP_BUILD_MAX_ALTERNATES) continue;
    const correct = idOf;
    const alternates = orders
      .filter((o) => o.join(' ') !== correct.join(' '))
      .sort((a, b) => compareLemmas(a.join(' '), b.join(' ')));
    return {
      fields: {
        prompt: PROMPTS.tapBuild,
        tiles: display.map((pos, i) => ({ id: `t${i + 1}`, text: texts[pos] ?? '' })),
        sourceText: example.bn,
      },
      key: { correct, alternates },
    };
  }
  return 'no-buildable-example';
};

/**
 * The word's family (CSQ11) as forms, the headword itself and malformed entries dropped,
 * so a hand-edited `word_family` from Postgres cannot make the word its own alternate.
 */
function familyForms(word: WordRecord): { form: string; pos: SensePos }[] {
  const own = word.lemma.toLowerCase();
  return word.wordFamily
    .map(parseFamilyEntry)
    .filter((f): f is { form: string; pos: SensePos } => f !== null)
    .filter((f) => f.form.toLowerCase() !== own);
}

/**
 * `type_translate_en`: Bangla gloss → type the English. Any other word in the set with
 * that same gloss is also right, so it is an alternate — a learner must not lose a heart
 * for a true synonym. `09 §5` adds "alternates from word_family": the family forms of
 * this sense's part of speech (an adverb does not answer an adjective's gloss).
 * TODO(spec): which family forms answer a gloss — this takes same-POS forms, so a verb's
 * inflections ("decided" for "decide") are accepted.
 */
const genTypeTranslateEn: Generator = ({ word, sense, index }) => {
  const gloss = primaryGloss(sense);
  const synonyms = (index.lemmasByGloss.get(glossKey(gloss)) ?? []).filter((l) => l !== word.lemma);
  const family = familyForms(word)
    .filter((f) => f.pos === sense.pos)
    .map((f) => f.form);
  const alternates = [...new Set([...synonyms, ...family])].slice(0, ANSWER_KEY_MAX_ALTERNATES);
  return {
    fields: { prompt: PROMPTS.typeTranslateEn, sourceBn: gloss },
    key: { correct: word.lemma, alternates },
  };
};

/** A distractor chip in the answer's case, so capitalisation does not give the answer away. */
function caseLike(surface: string, lemma: string): string {
  if (surface.length > 1 && surface === surface.toUpperCase()) return lemma.toUpperCase();
  const first = surface.charAt(0);
  if (first !== first.toLowerCase()) return lemma.charAt(0).toUpperCase() + lemma.slice(1);
  return lemma;
}

/**
 * `fill_blank`: blank the word in an example (`09 §5`) and answer by chip — the answer
 * and three `§5.1` distractors. The lemma must appear exactly once, as written: no
 * inflection is guessed (a guessed "goed" is worse than no item).
 */
const genFillBlank: Generator = ({ word, sense, rng, index }) => {
  for (const example of sense.examples) {
    const matches = [...example.en.matchAll(lemmaPattern(word.lemma))];
    const match = matches[0];
    if (matches.length !== 1 || match === undefined) continue;
    const ds = pickDistractors(index, word, sense, rng, MCQ_DISTRACTOR_COUNT, false);
    if (ds === null) return 'insufficient-distractors';
    const surface = match[0];
    const template =
      example.en.slice(0, match.index) + BLANK + example.en.slice(match.index + surface.length);
    const chips = shuffled([surface, ...ds.map((d) => caseLike(surface, d.word.lemma))], rng);
    return {
      fields: {
        prompt: PROMPTS.fillBlank,
        template,
        chips: chips.map((text, i) => ({ id: `c${i + 1}`, text })),
      },
      key: { correct: surface },
    };
  }
  return 'lemma-not-in-example';
};

/**
 * `word_form` (`02 §5.2` "right form of the verb/word"; `09 §5` "needs word_family ≥ 2"):
 * an example sentence with one family form blanked, the headword in brackets
 * (`WordFormExercise.lemma`, "(go)"), the blanked form as the key. The first example, and
 * in it the longest form, that occurs exactly once as written wins — longest first so
 * "deciding" is not matched as "decide". No alternates: which other forms would also fit
 * the gap is not knowable here, so `09 §5.2`'s 10% spot check is the guard.
 * TODO(spec): alternates for a gap two forms fit ("I ___ to go" takes decide and decided).
 */
const genWordForm: Generator = ({ word, sense }) => {
  const forms = familyForms(word)
    .map((f) => f.form)
    .sort((a, b) => b.length - a.length || compareLemmas(a, b));
  if (forms.length < WORD_FORM_MIN_FAMILY) return 'no-word-family';
  for (const example of sense.examples) {
    for (const form of forms) {
      const matches = [...example.en.matchAll(lemmaPattern(form))];
      const match = matches[0];
      if (matches.length !== 1 || match === undefined) continue;
      const surface = match[0];
      return {
        fields: {
          prompt: PROMPTS.wordForm,
          template:
            example.en.slice(0, match.index) +
            BLANK +
            example.en.slice(match.index + surface.length),
          lemma: word.lemma,
        },
        key: { correct: surface },
      };
    }
  }
  return 'no-family-form-in-example';
};

/** `dictation`: hear an example sentence, type it. */
const genDictation: Generator = ({ sense, audioFor }) => {
  for (const example of sense.examples) {
    const audio = audioFor({ kind: 'example', text: example.en });
    if (audio === undefined) continue;
    return { fields: { prompt: PROMPTS.dictation, audio }, key: { correct: example.en } };
  }
  return 'no-audio';
};

/**
 * `error_correct` (`09 §5`: "from l1_error_patterns ⨯ this word"): a pattern whose
 * mistake or correction contains the lemma. Lowest `frequencyRank` first, then text.
 * The key is the replacement for the span; other "A / B" corrections are alternates
 * when they differ only inside the same span.
 */
const genErrorCorrect: Generator = ({ word, senseIndex, patterns }) => {
  if (senseIndex > 0) return 'not-first-sense';
  const ordered = [...patterns].sort(
    (a, b) =>
      (a.frequencyRank ?? Number.MAX_SAFE_INTEGER) - (b.frequencyRank ?? Number.MAX_SAFE_INTEGER) ||
      compareLemmas(a.wrongForm, b.wrongForm),
  );
  const lemma = word.lemma.toLowerCase();
  for (const pattern of ordered) {
    const [primary, ...others] = corrections(pattern);
    if (primary === undefined) continue;
    const span = errorSpan(pattern.wrongForm, primary);
    if (span === null) continue;
    const involved = [pattern.wrongForm.slice(span.start, span.end), span.replacement].some(
      (text) => lemmaPattern(lemma, 'iu').test(text),
    );
    if (!involved) continue;
    const before = pattern.wrongForm.slice(0, span.start);
    const after = pattern.wrongForm.slice(span.end);
    const alternates = others
      .filter(
        (c) => c.startsWith(before) && c.endsWith(after) && c.length > before.length + after.length,
      )
      .map((c) => c.slice(before.length, c.length - after.length).trim())
      .filter((c) => c.length > 0 && c !== span.replacement);
    return {
      fields: { prompt: PROMPTS.errorCorrect, sentence: pattern.wrongForm },
      key: {
        correct: span.replacement,
        alternates,
        span: { start: span.start, end: span.end },
      },
    };
  }
  return 'no-error-pattern';
};

/**
 * `mnemonic_recall`: the reviewer's picked mnemonic (D12 — authored, never generated)
 * with the English word masked, since the house style opens with it ("concise → …").
 */
const genMnemonicRecall: Generator = ({ word, sense, senseIndex }) => {
  const pick = word.review?.mnemonicPicks[senseIndex] ?? null;
  if (pick === null) return 'mnemonic-not-picked';
  if (!sense.mnemonic.needed || sense.mnemonic.technique === 'direct_map') return 'direct-map';
  const text = sense.mnemonic.candidates[pick] ?? '';
  return {
    fields: {
      prompt: PROMPTS.mnemonicRecall,
      mnemonicId: contentUuid(`mnemonic:${word.lemma}:${senseIndex}:${pick}`),
      mnemonicText: text.replace(lemmaPattern(word.lemma), BLANK),
    },
    key: { correct: word.lemma },
  };
};

export const GENERATORS: Record<MvpExerciseType, Generator> = {
  mcq_text: genMcqText,
  mcq_audio: genMcqAudio,
  match_pairs: genMatchPairs,
  tap_build: genTapBuild,
  type_translate_en: genTypeTranslateEn,
  fill_blank: genFillBlank,
  word_form: genWordForm,
  dictation: genDictation,
  error_correct: genErrorCorrect,
  mnemonic_recall: genMnemonicRecall,
};

/** Types whose options the `09 §5.1` semantic-closeness rule applies to. */
const DISTRACTOR_TYPES: readonly MvpExerciseType[] = ['mcq_text', 'mcq_audio', 'fill_blank'];

/** `ex_<lemma>_s<n>_<type>`. The lemma part is lowercase ASCII, so a collision is checked. */
export function exerciseSlug(lemma: string, senseIndex: number, type: MvpExerciseType): string {
  const part = lemma
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `ex_${part}_s${senseIndex + 1}_${type}`;
}

/** The deterministic id `09-load` gives this sense, so an item can name its SRS target (I3). */
export function senseId(lemma: string, senseIndex: number): string {
  return contentUuid(`sense:${lemma}:${senseIndex}`);
}

export interface GenerateReport {
  readonly words: number;
  readonly senses: number;
  readonly items: number;
  readonly generated: Record<MvpExerciseType, number>;
  readonly skipped: Record<MvpExerciseType, Partial<Record<SkipReason, number>>>;
  /** Items in the `09 §5.2` spot-check sample. */
  readonly spotCheck: number;
  /**
   * Items with distractors whose "semantically close" rule (`09 §5.1`) was not checked:
   * the v0.1 data has no WordNet hypernyms or embeddings (`09 §11` NQ6).
   */
  readonly semanticCloseUnchecked: number;
  readonly generatorVersion: string;
}

export interface GenerateOptions {
  readonly errorPatterns?: readonly ErrorPattern[];
  readonly audioFor?: AudioLookup;
}

/**
 * Every item for every sense of every word, sorted by lemma, sense, then the
 * `MVP_EXERCISE_TYPES` order. Input order does not matter. Each row is parsed against
 * `@boro/schemas` before it is returned, so a generator bug throws here, not in the app.
 */
export function generateExercises(
  records: readonly WordRecord[],
  options: GenerateOptions = {},
): { items: GeneratedExercise[]; report: GenerateReport } {
  const patterns = options.errorPatterns ?? [];
  const audioFor = options.audioFor ?? noAudio;
  const index = buildIndex(records, patterns);
  const generated = Object.fromEntries(MVP_EXERCISE_TYPES.map((t) => [t, 0])) as Record<
    MvpExerciseType,
    number
  >;
  const skips = new Map<MvpExerciseType, Map<SkipReason, number>>();
  const items: GeneratedExercise[] = [];
  const slugOwner = new Map<string, string>();
  let senses = 0;
  let spotCheck = 0;
  let unchecked = 0;

  for (const word of index.records) {
    word.senses.forEach((sense, senseIndex) => {
      senses += 1;
      for (const type of MVP_EXERCISE_TYPES) {
        const slug = exerciseSlug(word.lemma, senseIndex, type);
        const owner = slugOwner.get(slug);
        if (owner !== undefined && owner !== word.lemma) {
          throw new Error(`slug collision: ${owner} and ${word.lemma} both give ${slug}`);
        }
        slugOwner.set(slug, word.lemma);
        const rng = seededRng(slug);
        const out = GENERATORS[type]({
          word,
          sense,
          senseIndex,
          rng,
          index,
          patterns,
          audioFor,
        });
        if (typeof out === 'string') {
          const byReason = skips.get(type) ?? new Map<SkipReason, number>();
          byReason.set(out, (byReason.get(out) ?? 0) + 1);
          skips.set(type, byReason);
          continue;
        }
        const id = contentUuid(`exercise:${slug}`);
        const spot = inSample(slug, SPOT_CHECK_RATE[type]);
        items.push(
          generatedExerciseSchema.parse({
            slug,
            lemma: word.lemma,
            senseIndex,
            generatorVersion: GENERATOR_VERSION,
            status: 'draft',
            spotCheck: spot,
            exercise: {
              id,
              slug,
              type,
              skillKey: EXERCISE_SKILL[type],
              wordSenseId: senseId(word.lemma, senseIndex),
              ...out.fields,
            },
            answerKey: { exerciseId: id, type, ...out.key },
          }),
        );
        generated[type] += 1;
        if (spot) spotCheck += 1;
        if (DISTRACTOR_TYPES.includes(type)) unchecked += 1;
      }
    });
  }

  const skipped = Object.fromEntries(
    MVP_EXERCISE_TYPES.map((t) => {
      const byReason = skips.get(t) ?? new Map<SkipReason, number>();
      return [
        t,
        Object.fromEntries(
          SKIP_REASONS.filter((r) => byReason.has(r)).map((r) => [r, byReason.get(r)]),
        ),
      ];
    }),
  ) as GenerateReport['skipped'];

  return {
    items,
    report: {
      words: index.records.length,
      senses,
      items: items.length,
      generated,
      skipped,
      spotCheck,
      semanticCloseUnchecked: unchecked,
      generatorVersion: GENERATOR_VERSION,
    },
  };
}
