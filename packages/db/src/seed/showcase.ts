/**
 * The showcase fixture — a small development course for testing the app on a phone.
 *
 * **Not learner content.** The same rule as the T-008 seed (`seed/mvp.ts`): `I6` requires
 * a human to approve every item that reaches a learner, and `I5` governs where real
 * content comes from (`21 §2`). Every item here is hand-written, original and simple; its
 * only job is to give a development database enough lessons to exercise the path (T-033),
 * every exercise type the app renders and the server grades (T-027/T-028), review (T-030)
 * and offline packs (T-031). The real pipeline is T-011→T-018.
 *
 * Three units after the T-008 unit, each four lessons and a checkpoint, fifteen words.
 * Every lesson is published (`lesson_versions`, AQ24), so `POST /v1/learn/lesson-sessions`
 * works and each unit offers an offline pack.
 *
 * Idempotent, like `seedMvp`: fixed UUIDv7-shaped ids, upserts that set every field the
 * fixture owns, and a lesson is published again only when its content changed. Ids are
 * positional (unit, lesson, item), so append items rather than reorder them. There is no
 * teardown, for the reason `seed/mvp.ts` gives.
 */
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  notInArray,
  sql,
} from 'drizzle-orm';
import { Exercise, ExerciseAnswerKey, type LocalisedText, type SkillKey } from '@boro/schemas';
import type { Database } from '../client.js';
import {
  lessonVersions,
  lessonWords,
  lessons,
  units,
  wordSenses,
  words,
  exercises,
} from '../schema/curriculum.js';
import { users } from '../schema/identity.js';
import { srsCards } from '../schema/learning.js';
import { translations } from '../schema/translations.js';
import { CONTENT_LOCALE } from '../contentLocale.js';
import { canonicalJson, publishLessonVersion } from '../queries/publish.js';
import { SEED_IDS, seedMvp } from './mvp.js';

/** The types this fixture authors: the ten v0.1 types minus the two that need audio. */
export const SHOWCASE_TYPES = [
  'mcq_text',
  'match_pairs',
  'tap_build',
  'type_translate_en',
  'fill_blank',
  'word_form',
  'error_correct',
  'mnemonic_recall',
] as const;
export type ShowcaseType = (typeof SHOWCASE_TYPES)[number];

/**
 * `mcq_audio` and `dictation` are left out: there is no audio asset pipeline yet (T-015),
 * and the content generator's rule is that audio is never faked. A made-up URL would only
 * show the audio button's error state.
 */
export const SHOWCASE_SKIPPED_TYPES = ['mcq_audio', 'dictation'] as const;

/** The correct answer to an item, in the shape `POST …/answers` takes. */
export type ShowcaseAnswer =
  | { readonly kind: 'option'; readonly optionId: string }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'sequence'; readonly tokenIds: readonly string[] }
  | { readonly kind: 'pairs'; readonly pairs: Readonly<Record<string, string>> }
  | {
      readonly kind: 'span_and_text';
      readonly span: { readonly start: number; readonly end: number };
      readonly text: string;
    };

// ── ids ──────────────────────────────────────────────────────────────────────

/** UUIDv7-shaped, like `SEED_IDS`; the `8100` group keeps them apart from the T-008 ids. */
const ID_PREFIX = '01932000-0000-7000-8100-';
const KIND = { unit: 1, lesson: 2, word: 3, sense: 4, exercise: 5, mnemonic: 6 } as const;

function sid(kind: number, n: number): string {
  return `${ID_PREFIX}${kind.toString(16).padStart(2, '0')}${n.toString(16).padStart(10, '0')}`;
}

/** The units follow the T-008 unit (ordinal 1) in the same course. */
const FIRST_UNIT_ORDINAL = 2;

// ── the authoring DSL ────────────────────────────────────────────────────────

interface WordSpec {
  readonly lemma: string;
  readonly pos: 'noun' | 'verb' | 'adjective';
  /** The Bangla gloss. Stored in `translations`, never on the word (CLAUDE.md §7). */
  readonly gloss: string;
  readonly def: string;
}

interface ItemDraft {
  readonly type: ShowcaseType;
  readonly word: WordSpec;
  /** The payload without `id`/`type`, which come from the row. */
  readonly fields: Record<string, unknown>;
  readonly key: {
    readonly correct: string | readonly string[];
    readonly alternates?: readonly string[];
    readonly span?: { readonly start: number; readonly end: number };
    readonly pairs?: Readonly<Record<string, string>>;
  };
  readonly answer: ShowcaseAnswer;
}

interface LessonDraft {
  readonly slug: string;
  readonly title: LocalisedText;
  readonly kind: 'lesson' | 'checkpoint';
  /** The words this lesson introduces (`lesson_words.role = 'teaches'`); a checkpoint's
   *  repair set points back at them (GQ25). Other words its items use are `reviews`. */
  readonly teaches: readonly WordSpec[];
  readonly items: readonly ItemDraft[];
}

interface UnitDraft {
  readonly slug: string;
  readonly title: LocalisedText;
  readonly words: readonly WordSpec[];
  readonly lessons: readonly LessonDraft[];
}

/**
 * Instruction lines. The same wording as the content generator's (`tools/content/src/
 * prompts.ts`, P106), which `packages/db` cannot import; `word_form` has none there.
 */
const PROMPT = {
  mcqText: (gloss: string): LocalisedText => ({
    bn: `"${gloss}"-এর ইংরেজি কোনটি?`,
    en: `Which English word means "${gloss}"?`,
  }),
  matchPairs: { bn: 'জোড়া মেলাও', en: 'Match the pairs' },
  tapBuild: { bn: 'বাক্যটি ইংরেজিতে সাজাও', en: 'Build the sentence in English' },
  typeTranslateEn: { bn: 'ইংরেজিতে লেখো', en: 'Write this in English' },
  fillBlank: { bn: 'খালি জায়গায় সঠিক শব্দটি বসাও', en: 'Fill in the blank' },
  wordForm: { bn: 'বন্ধনীর শব্দটির সঠিক রূপ লেখো', en: 'Write the correct form of the word' },
  errorCorrect: { bn: 'ভুলটি খুঁজে ঠিক করো', en: 'Find and fix the mistake' },
  mnemonicRecall: {
    bn: 'মনে রাখার কৌশলটি দেখে শব্দটি লেখো',
    en: 'Write the word this memory trick is for',
  },
} as const;

/** `tools/content` `EXERCISE_SKILL`. */
const SKILL: Record<ShowcaseType, SkillKey> = {
  mcq_text: 'vocabulary',
  match_pairs: 'vocabulary',
  tap_build: 'grammar',
  type_translate_en: 'vocabulary',
  fill_blank: 'grammar',
  word_form: 'grammar',
  error_correct: 'grammar',
  mnemonic_recall: 'vocabulary',
};

const LETTERS = ['a', 'b', 'c', 'd'] as const;

function mcq(word: WordSpec, options: readonly string[], correctIndex: number): ItemDraft {
  const correct = LETTERS[correctIndex];
  if (correct === undefined || options[correctIndex] === undefined) {
    throw new Error(`showcase: mcq for "${word.lemma}" has no option ${correctIndex}`);
  }
  return {
    type: 'mcq_text',
    word,
    fields: {
      prompt: PROMPT.mcqText(word.gloss),
      options: options.map((text, i) => ({ id: LETTERS[i] ?? `o${i}`, text })),
    },
    key: { correct },
    answer: { kind: 'option', optionId: correct },
  };
}

/** English on the left in the given order, Bangla on the right rotated by `shift`. */
function pairs(ws: readonly WordSpec[], shift = 2): ItemDraft {
  const first = ws[0];
  if (first === undefined) throw new Error('showcase: match_pairs needs words');
  const right = ws.map((_, i) => ws[(i + shift) % ws.length] as WordSpec);
  const map: Record<string, string> = {};
  ws.forEach((w, i) => {
    map[`l${i + 1}`] = `r${right.indexOf(w) + 1}`;
  });
  return {
    type: 'match_pairs',
    word: first,
    fields: {
      prompt: PROMPT.matchPairs,
      left: ws.map((w, i) => ({ id: `l${i + 1}`, text: w.lemma })),
      right: right.map((w, i) => ({ id: `r${i + 1}`, textBn: w.gloss })),
    },
    // `correct` is empty for this type; the pairs are the key (P50).
    key: { correct: [], pairs: map },
    answer: { kind: 'pairs', pairs: map },
  };
}

/**
 * Tiles are the sentence's words, shown in `display` order (a permutation of word
 * positions). Tile ids follow the display order, so an id never leaks the answer.
 */
function tap(
  word: WordSpec,
  sentence: string,
  sourceBn: string,
  display: readonly number[],
): ItemDraft {
  const tokens = sentence.split(' ');
  const sorted = [...display].sort((a, b) => a - b);
  if (sorted.join() !== tokens.map((_, i) => i).join() || new Set(tokens).size !== tokens.length) {
    throw new Error(`showcase: tap_build "${sentence}" needs unique words and a full permutation`);
  }
  const tokenIds = tokens.map((_, pos) => `t${display.indexOf(pos) + 1}`);
  return {
    type: 'tap_build',
    word,
    fields: {
      prompt: PROMPT.tapBuild,
      tiles: display.map((pos, i) => ({ id: `t${i + 1}`, text: tokens[pos] ?? '' })),
      sourceText: sourceBn,
    },
    key: { correct: tokenIds },
    answer: { kind: 'sequence', tokenIds },
  };
}

function typeEn(word: WordSpec, alternates: readonly string[] = []): ItemDraft {
  return {
    type: 'type_translate_en',
    word,
    fields: { prompt: PROMPT.typeTranslateEn, sourceBn: word.gloss },
    key: { correct: word.lemma, alternates },
    answer: { kind: 'text', text: word.lemma },
  };
}

/** Typed when `chips` is absent; tapped (answered by chip id) when present. */
function blank(
  word: WordSpec,
  template: string,
  correct: string,
  chips?: readonly string[],
): ItemDraft {
  const chipRows = chips?.map((text, i) => ({ id: `c${i + 1}`, text }));
  const chip = chipRows?.find((c) => c.text === correct);
  if (chipRows !== undefined && chip === undefined) {
    throw new Error(`showcase: fill_blank "${template}" has no chip "${correct}"`);
  }
  return {
    type: 'fill_blank',
    word,
    fields: {
      prompt: PROMPT.fillBlank,
      template,
      ...(chipRows !== undefined ? { chips: chipRows } : {}),
    },
    key: { correct },
    answer:
      chip !== undefined ? { kind: 'option', optionId: chip.id } : { kind: 'text', text: correct },
  };
}

function form(word: WordSpec, template: string, lemma: string, correct: string): ItemDraft {
  return {
    type: 'word_form',
    word,
    fields: { prompt: PROMPT.wordForm, template, lemma },
    key: { correct },
    answer: { kind: 'text', text: correct },
  };
}

/**
 * `wrong` must be whole words, once: the app's span picker selects whitespace tokens
 * (`packages/ui` `SpanPicker`), so a span off token edges could never be tapped.
 */
function fix(word: WordSpec, sentence: string, wrong: string, correct: string): ItemDraft {
  const starts: number[] = [];
  for (let at = sentence.indexOf(wrong); at !== -1; at = sentence.indexOf(wrong, at + 1)) {
    const before = at === 0 ? ' ' : sentence[at - 1];
    const after = sentence[at + wrong.length] ?? ' ';
    if (before === ' ' && after === ' ') starts.push(at);
  }
  const start = starts[0];
  if (starts.length !== 1 || start === undefined) {
    throw new Error(`showcase: error_correct "${sentence}" needs "${wrong}" once, as whole words`);
  }
  const span = { start, end: start + wrong.length };
  return {
    type: 'error_correct',
    word,
    fields: { prompt: PROMPT.errorCorrect, sentence },
    key: { correct, span },
    answer: { kind: 'span_and_text', span, text: correct },
  };
}

/** `mnemonicId` is a fixed id per mnemonic; no `mnemonics` row is needed to serve it. */
function mnemo(word: WordSpec, n: number, text: string): ItemDraft {
  return {
    type: 'mnemonic_recall',
    word,
    fields: {
      prompt: PROMPT.mnemonicRecall,
      mnemonicId: sid(KIND.mnemonic, n),
      mnemonicText: text,
    },
    key: { correct: word.lemma },
    answer: { kind: 'text', text: word.lemma },
  };
}

// ── the content ──────────────────────────────────────────────────────────────

const w = (lemma: string, pos: WordSpec['pos'], gloss: string, def: string): WordSpec => ({
  lemma,
  pos,
  gloss,
  def,
});

const rice = w('rice', 'noun', 'ভাত', 'Small white grains that are cooked and eaten.');
const egg = w('egg', 'noun', 'ডিম', 'A round thing a hen lays, which people cook and eat.');
const price = w('price', 'noun', 'দাম', 'How much money something costs.');
const cheap = w('cheap', 'adjective', 'সস্তা', 'Not costing much money.');
const buy = w('buy', 'verb', 'কেনা', 'To get something by paying money for it.');

const mother = w('mother', 'noun', 'মা', 'A woman who has a child.');
const kitchen = w('kitchen', 'noun', 'রান্নাঘর', 'The room where food is cooked.');
const cook = w('cook', 'verb', 'রান্না করা', 'To make food ready to eat by heating it.');
const sleep = w('sleep', 'verb', 'ঘুমানো', 'To rest with your eyes closed, usually at night.');
const window_ = w('window', 'noun', 'জানালা', 'An opening in a wall that lets in light and air.');

const rickshaw = w('rickshaw', 'noun', 'রিকশা', 'A small three-wheeled vehicle pulled by a cycle.');
const rain = w('rain', 'noun', 'বৃষ্টি', 'Water that falls from the clouds.');
const bridge = w(
  'bridge',
  'noun',
  'সেতু',
  'A structure built over a river so people can cross it.',
);
const late = w('late', 'adjective', 'দেরি', 'After the usual or expected time.');
const walk = w('walk', 'verb', 'হাঁটা', 'To move on foot.');

const UNITS: readonly UnitDraft[] = [
  {
    slug: 'sc-u02-market',
    title: { bn: 'বাজারে চলো', en: 'Off to the market' },
    words: [rice, egg, price, cheap, buy],
    lessons: [
      {
        // The first showcase lesson carries one item of every authored type, so a phone
        // test reaches all of them without playing the whole course.
        slug: 'sc-u02-l1',
        title: { bn: 'সব রকম অনুশীলন', en: 'Every kind of exercise' },
        kind: 'lesson',
        teaches: [cheap, buy],
        items: [
          mcq(rice, ['Egg', 'Rice', 'Salt', 'Price'], 1),
          pairs([rice, egg, price, cheap, buy]),
          tap(
            buy,
            'I buy vegetables from the bazaar',
            'আমি বাজার থেকে সবজি কিনি।',
            [3, 0, 5, 1, 4, 2],
          ),
          typeEn(egg, ['an egg']),
          blank(price, 'The ___ of fish is high today.', 'price'),
          form(buy, 'Yesterday I ___ six eggs.', 'buy', 'bought'),
          fix(cheap, 'Potatoes is cheap in winter.', 'is', 'are'),
          mnemo(cheap, 1, '___ (চিপ) — চিপসের প্যাকেট খুব সস্তা, তাই ___ মানে সস্তা।'),
        ],
      },
      {
        slug: 'sc-u02-l2',
        title: { bn: 'দাম কত?', en: 'How much is it?' },
        kind: 'lesson',
        teaches: [price],
        items: [
          mcq(price, ['Price', 'Rice', 'Cheap', 'Buy'], 0),
          blank(cheap, 'Potatoes are ___ in winter.', 'cheap', ['late', 'cheap', 'long']),
          typeEn(buy),
          tap(price, 'The price of fish is high', 'মাছের দাম বেশি।', [4, 2, 0, 5, 1, 3]),
        ],
      },
      {
        slug: 'sc-u02-l3',
        title: { bn: 'ভাত আর ডিম', en: 'Rice and eggs' },
        kind: 'lesson',
        teaches: [rice, egg],
        items: [
          mcq(egg, ['Rice', 'Window', 'Egg', 'Rain'], 2),
          typeEn(rice),
          blank(rice, 'We eat ___ every day.', 'rice'),
          fix(buy, 'I go to the bazaar for buy fish.', 'for', 'to'),
        ],
      },
      {
        slug: 'sc-u02-l4',
        title: { bn: 'আরেকটু অনুশীলন', en: 'A little more practice' },
        kind: 'lesson',
        teaches: [],
        items: [
          mnemo(price, 2, '___ (প্রাইস) — দোকানের প্রাইস ট্যাগে লেখা থাকে জিনিসের দাম।'),
          form(egg, 'She bought six ___.', 'egg', 'eggs'),
          pairs([rice, egg, price, cheap], 1),
          mcq(cheap, ['Late', 'Cheap', 'Long', 'Price'], 1),
        ],
      },
      {
        slug: 'sc-u02-cp',
        title: { bn: 'ইউনিট পরীক্ষা: বাজার', en: 'Unit check: the market' },
        kind: 'checkpoint',
        teaches: [],
        items: [
          typeEn(rice),
          blank(egg, 'I want one ___, please.', 'egg'),
          mcq(price, ['Prize', 'Rice', 'Price', 'Egg'], 2),
          typeEn(cheap),
          form(buy, 'We ___ rice last week.', 'buy', 'bought'),
        ],
      },
    ],
  },
  {
    slug: 'sc-u03-home',
    title: { bn: 'আমার বাড়ি', en: 'My home' },
    words: [mother, kitchen, cook, sleep, window_],
    lessons: [
      {
        slug: 'sc-u03-l1',
        title: { bn: 'বাড়ির মানুষ', en: 'People at home' },
        kind: 'lesson',
        teaches: [mother, cook],
        items: [
          mcq(mother, ['Mother', 'Kitchen', 'Window', 'Bridge'], 0),
          typeEn(mother, ['mom', 'mum']),
          tap(mother, 'My mother is a teacher', 'আমার মা একজন শিক্ষক।', [2, 4, 0, 3, 1]),
          fix(cook, 'My mother cook rice every day.', 'cook', 'cooks'),
        ],
      },
      {
        slug: 'sc-u03-l2',
        title: { bn: 'রান্নাঘরে', en: 'In the kitchen' },
        kind: 'lesson',
        teaches: [kitchen],
        items: [
          mcq(kitchen, ['Window', 'Kitchen', 'Mother', 'Rickshaw'], 1),
          blank(kitchen, 'The ___ is next to my room.', 'kitchen', ['window', 'bridge', 'kitchen']),
          form(cook, 'Last night my father ___ dal.', 'cook', 'cooked'),
          typeEn(cook),
          mnemo(kitchen, 3, '___ (কিচেন) — কিচকিচ শব্দে হাঁড়ি-পাতিল নড়ে রান্নাঘরে।'),
        ],
      },
      {
        slug: 'sc-u03-l3',
        title: { bn: 'ঘুমের সময়', en: 'Time to sleep' },
        kind: 'lesson',
        teaches: [sleep],
        items: [
          mcq(sleep, ['Walk', 'Cook', 'Sleep', 'Buy'], 2),
          typeEn(sleep),
          fix(sleep, 'I am sleep at ten every night.', 'am sleep', 'sleep'),
          tap(
            sleep,
            'I sleep at ten every night',
            'আমি প্রতি রাতে দশটায় ঘুমাই।',
            [5, 1, 3, 0, 4, 2],
          ),
        ],
      },
      {
        slug: 'sc-u03-l4',
        title: { bn: 'জানালা খোলো', en: 'Open the window' },
        kind: 'lesson',
        teaches: [window_],
        items: [
          mcq(window_, ['Window', 'Late', 'Rain', 'Egg'], 0),
          blank(window_, 'Please open the ___.', 'window'),
          mnemo(window_, 4, '___ (উইন্ডো) — উইন্ড মানে বাতাস; বাতাস ঢোকে জানালা দিয়ে।'),
          pairs([mother, kitchen, cook, sleep, window_], 3),
        ],
      },
      {
        slug: 'sc-u03-cp',
        title: { bn: 'ইউনিট পরীক্ষা: বাড়ি', en: 'Unit check: home' },
        kind: 'checkpoint',
        teaches: [],
        items: [
          mcq(mother, ['Teacher', 'Mother', 'Sister', 'Kitchen'], 1),
          typeEn(kitchen),
          form(cook, 'She ___ rice every morning.', 'cook', 'cooks'),
          blank(sleep, 'I ___ at ten every night.', 'sleep'),
          typeEn(window_),
        ],
      },
    ],
  },
  {
    slug: 'sc-u04-out',
    title: { bn: 'পথে-ঘাটে', en: 'Out and about' },
    words: [rickshaw, rain, bridge, late, walk],
    lessons: [
      {
        slug: 'sc-u04-l1',
        title: { bn: 'রিকশায় চড়ি', en: 'Taking a rickshaw' },
        kind: 'lesson',
        teaches: [rickshaw, walk],
        items: [
          mcq(rickshaw, ['Bus', 'Rickshaw', 'Bridge', 'Boat'], 1),
          typeEn(rickshaw),
          tap(
            rickshaw,
            'We took a rickshaw to school',
            'আমরা রিকশায় করে স্কুলে গেলাম।',
            [3, 5, 0, 2, 4, 1],
          ),
          fix(walk, 'Every day I walks to the station.', 'walks', 'walk'),
        ],
      },
      {
        slug: 'sc-u04-l2',
        title: { bn: 'বৃষ্টির দিন', en: 'A rainy day' },
        kind: 'lesson',
        teaches: [rain],
        items: [
          mcq(rain, ['Rain', 'Sun', 'Wind', 'Late'], 0),
          blank(rain, 'The ___ stopped at noon.', 'rain', ['bridge', 'rain', 'window']),
          fix(rain, 'Yesterday it rain a lot.', 'rain', 'rained'),
          typeEn(rain),
        ],
      },
      {
        slug: 'sc-u04-l3',
        title: { bn: 'নদীর ওপর সেতু', en: 'A bridge over the river' },
        kind: 'lesson',
        teaches: [bridge],
        items: [
          mcq(bridge, ['River', 'Road', 'Bridge', 'Boat'], 2),
          typeEn(bridge),
          tap(bridge, 'The bridge is very long', 'সেতুটা অনেক লম্বা।', [3, 0, 4, 2, 1]),
          form(bridge, 'Dhaka has many ___.', 'bridge', 'bridges'),
        ],
      },
      {
        slug: 'sc-u04-l4',
        title: { bn: 'দেরি কোরো না', en: "Don't be late" },
        kind: 'lesson',
        teaches: [late],
        items: [
          mcq(late, ['Early', 'Late', 'Cheap', 'Long'], 1),
          blank(late, 'The bus is ___ again.', 'late'),
          mnemo(late, 5, '___ (লেট) — লেট করে উঠলে স্কুলে দেরি হয়ে যায়।'),
          form(walk, 'Yesterday we ___ to the river.', 'walk', 'walked'),
          pairs([rickshaw, rain, bridge, late, walk], 4),
        ],
      },
      {
        slug: 'sc-u04-cp',
        title: { bn: 'ইউনিট পরীক্ষা: পথে-ঘাটে', en: 'Unit check: out and about' },
        kind: 'checkpoint',
        teaches: [],
        items: [
          typeEn(rickshaw),
          mcq(rain, ['Window', 'Rain', 'Rice', 'Walk'], 1),
          blank(bridge, 'The ___ is very long.', 'bridge', ['bridge', 'kitchen', 'price']),
          typeEn(late),
          typeEn(walk),
        ],
      },
    ],
  },
];

// ── the plan: the drafts with ids, validated against the contract ────────────

export interface ShowcaseWord {
  readonly id: string;
  readonly senseId: string;
  readonly lemma: string;
  readonly pos: string;
  readonly gloss: string;
  readonly def: string;
}

export interface ShowcaseItem {
  readonly id: string;
  readonly ordinal: number;
  readonly type: ShowcaseType;
  readonly payload: Record<string, unknown>;
  readonly answerKey: Record<string, unknown>;
  readonly wordId: string;
  readonly senseId: string;
  readonly answer: ShowcaseAnswer;
}

export interface ShowcaseLesson {
  readonly id: string;
  readonly unitId: string;
  readonly ordinal: number;
  readonly slug: string;
  readonly title: LocalisedText;
  readonly kind: 'lesson' | 'checkpoint';
  readonly words: readonly {
    readonly wordId: string;
    readonly senseId: string;
    readonly role: 'teaches' | 'reviews';
  }[];
  readonly items: readonly ShowcaseItem[];
}

export interface ShowcaseUnit {
  readonly id: string;
  readonly ordinal: number;
  readonly slug: string;
  readonly title: LocalisedText;
  readonly lessons: readonly ShowcaseLesson[];
}

export interface ShowcasePlan {
  readonly words: readonly ShowcaseWord[];
  readonly units: readonly ShowcaseUnit[];
  /** Every item's correct answer, by exercise id — for tests and for a tester's crib. */
  readonly answers: ReadonlyMap<string, ShowcaseAnswer>;
}

let cached: ShowcasePlan | null = null;

/**
 * The fixture with its ids, every item parsed against `Exercise` and `ExerciseAnswerKey`.
 * Built on first use, so a broken draft fails the seed and its test, not every import.
 */
export function showcasePlan(): ShowcasePlan {
  if (cached !== null) return cached;
  const wordIds = new Map<WordSpec, ShowcaseWord>();
  const allWords: ShowcaseWord[] = [];
  UNITS.forEach((unit, u) => {
    unit.words.forEach((spec, i) => {
      const n = (u + 1) * 0x100 + i + 1;
      const word: ShowcaseWord = {
        id: sid(KIND.word, n),
        senseId: sid(KIND.sense, n),
        lemma: spec.lemma,
        pos: spec.pos,
        gloss: spec.gloss,
        def: spec.def,
      };
      wordIds.set(spec, word);
      allWords.push(word);
    });
  });
  const wordOf = (spec: WordSpec): ShowcaseWord => {
    const found = wordIds.get(spec);
    if (found === undefined)
      throw new Error(`showcase: "${spec.lemma}" is not in any unit's words`);
    return found;
  };

  const answers = new Map<string, ShowcaseAnswer>();
  const builtUnits = UNITS.map((unit, u): ShowcaseUnit => {
    const unitId = sid(KIND.unit, u + 1);
    return {
      id: unitId,
      ordinal: FIRST_UNIT_ORDINAL + u,
      slug: unit.slug,
      title: unit.title,
      lessons: unit.lessons.map((lesson, l): ShowcaseLesson => {
        const items = lesson.items.map((draft, i): ShowcaseItem => {
          const id = sid(KIND.exercise, (u + 1) * 0x10000 + (l + 1) * 0x100 + i + 1);
          const word = wordOf(draft.word);
          const payload = { skillKey: SKILL[draft.type], ...draft.fields };
          const answerKey = {
            exerciseId: id,
            type: draft.type,
            correct: draft.key.correct,
            alternates: draft.key.alternates ?? [],
            ...(draft.key.span !== undefined ? { span: draft.key.span } : {}),
            ...(draft.key.pairs !== undefined ? { pairs: draft.key.pairs } : {}),
          };
          // The contract, exactly as the API will check it when it serves the item.
          Exercise.parse({ ...payload, id, type: draft.type });
          ExerciseAnswerKey.parse(answerKey);
          answers.set(id, draft.answer);
          return {
            id,
            ordinal: i + 1,
            type: draft.type,
            payload,
            answerKey,
            wordId: word.id,
            senseId: word.senseId,
            answer: draft.answer,
          };
        });
        const taught = new Set(lesson.teaches.map((t) => wordOf(t).id));
        const used = new Map<string, ShowcaseWord>();
        for (const t of lesson.teaches) used.set(wordOf(t).id, wordOf(t));
        // A checkpoint teaches nothing; only teaching lessons list their words.
        if (lesson.kind === 'lesson') {
          for (const d of lesson.items) used.set(wordOf(d.word).id, wordOf(d.word));
        }
        return {
          id: sid(KIND.lesson, (u + 1) * 0x100 + l + 1),
          unitId,
          ordinal: l + 1,
          slug: lesson.slug,
          title: lesson.title,
          kind: lesson.kind,
          words: [...used.values()].map((wd) => ({
            wordId: wd.id,
            senseId: wd.senseId,
            role: taught.has(wd.id) ? ('teaches' as const) : ('reviews' as const),
          })),
          items,
        };
      }),
    };
  });

  cached = { words: allWords, units: builtUnits, answers };
  return cached;
}

/** Fixed ids a caller can hardcode. */
export const SHOWCASE_IDS = {
  course: SEED_IDS.course,
  units: [sid(KIND.unit, 1), sid(KIND.unit, 2), sid(KIND.unit, 3)],
  /** The lesson with one item of every authored type. */
  samplerLesson: sid(KIND.lesson, 0x101),
} as const;

// ── writing it ───────────────────────────────────────────────────────────────

export interface ShowcaseResult {
  readonly units: number;
  readonly lessons: number;
  readonly exercises: number;
  /** Lessons that got a new `lesson_versions` snapshot on this run (0 on a re-run). */
  readonly published: number;
}

/**
 * Applies the fixture: the T-008 seed first (the course it hangs off), then the words,
 * units, lessons and items, then a snapshot for every lesson whose content changed.
 */
export async function seedShowcase(db: Database): Promise<ShowcaseResult> {
  const plan = showcasePlan();
  await seedMvp(db);
  await refuseCollisions(db, plan);

  for (const word of plan.words) {
    await db
      .insert(words)
      .values({
        id: word.id,
        lemma: word.lemma,
        pos: [word.pos],
        cefr: 'A1',
        band: 'beginner',
        status: 'live',
      })
      .onConflictDoUpdate({
        target: words.id,
        set: { lemma: word.lemma, pos: [word.pos], cefr: 'A1', band: 'beginner', status: 'live' },
      });
    await db
      .insert(wordSenses)
      .values({
        id: word.senseId,
        wordId: word.id,
        ordinal: 1,
        pos: word.pos,
        defSimpleEn: word.def,
        status: 'live',
      })
      .onConflictDoUpdate({
        target: wordSenses.id,
        set: { wordId: word.id, ordinal: 1, pos: word.pos, defSimpleEn: word.def, status: 'live' },
      });
    await upsertText(db, 'word_sense', word.senseId, 'gloss', CONTENT_LOCALE.bn, word.gloss);
  }

  let lessonCount = 0;
  let exerciseCount = 0;
  for (const unit of plan.units) {
    await db
      .insert(units)
      .values({
        id: unit.id,
        courseId: SEED_IDS.course,
        slug: unit.slug,
        ordinal: unit.ordinal,
        band: 'beginner',
        cefr: 'A1',
        status: 'live',
      })
      .onConflictDoUpdate({
        target: units.id,
        set: {
          courseId: SEED_IDS.course,
          slug: unit.slug,
          ordinal: unit.ordinal,
          band: 'beginner',
          cefr: 'A1',
          status: 'live',
          updatedAt: sql`now()`,
        },
      });
    await upsertTitle(db, 'unit', unit.id, unit.title);

    for (const lesson of unit.lessons) {
      lessonCount += 1;
      const minutes = lesson.kind === 'checkpoint' ? 4 : 3;
      await db
        .insert(lessons)
        .values({
          id: lesson.id,
          unitId: unit.id,
          slug: lesson.slug,
          ordinal: lesson.ordinal,
          kind: lesson.kind,
          estimatedMinutes: minutes,
          status: 'live',
        })
        // `current_version` is not the fixture's: publishing owns it.
        .onConflictDoUpdate({
          target: lessons.id,
          set: {
            unitId: unit.id,
            slug: lesson.slug,
            ordinal: lesson.ordinal,
            kind: lesson.kind,
            estimatedMinutes: minutes,
            status: 'live',
            updatedAt: sql`now()`,
          },
        });
      await upsertTitle(db, 'lesson', lesson.id, lesson.title);

      for (const item of lesson.items) {
        exerciseCount += 1;
        const fields = {
          lessonId: lesson.id,
          type: item.type,
          ordinal: item.ordinal,
          payload: item.payload,
          answerKey: item.answerKey,
          wordId: item.wordId,
          senseId: item.senseId,
          cefr: 'A1' as const,
          status: 'live' as const,
        };
        // Every field the fixture owns (`24 §6`: a partial upsert leaves a row half-old).
        await db
          .insert(exercises)
          .values({ id: item.id, ...fields })
          .onConflictDoUpdate({ target: exercises.id, set: { ...fields, updatedAt: sql`now()` } });
      }

      for (const lw of lesson.words) {
        await db
          .insert(lessonWords)
          .values({ lessonId: lesson.id, ...lw })
          .onConflictDoUpdate({
            target: [lessonWords.lessonId, lessonWords.wordId],
            set: { senseId: lw.senseId, role: lw.role },
          });
      }
    }
  }

  let published = 0;
  for (const unit of plan.units) {
    for (const lesson of unit.lessons) {
      if (!(await snapshotIsStale(db, lesson))) continue;
      await db.transaction((tx) =>
        publishLessonVersion(tx, { lessonId: lesson.id, actorId: null }),
      );
      published += 1;
    }
  }

  return { units: plan.units.length, lessons: lessonCount, exercises: exerciseCount, published };
}

/**
 * The fixture's natural keys must be free. A clash would surface as a bare 23505 on a
 * non-arbiter unique index (`words_lemma_key`, `units_course_id_ordinal_key`); this says
 * which row is in the way instead.
 */
async function refuseCollisions(db: Database, plan: ShowcasePlan): Promise<void> {
  const lemmaClash = await db
    .select({ id: words.id, lemma: words.lemma })
    .from(words)
    .where(
      and(
        inArray(
          words.lemma,
          plan.words.map((wd) => wd.lemma),
        ),
        notInArray(
          words.id,
          plan.words.map((wd) => wd.id),
        ),
      ),
    );
  const unitClash = await db
    .select({ id: units.id, ordinal: units.ordinal })
    .from(units)
    .where(
      and(
        eq(units.courseId, SEED_IDS.course),
        inArray(
          units.ordinal,
          plan.units.map((u) => u.ordinal),
        ),
        notInArray(
          units.id,
          plan.units.map((u) => u.id),
        ),
      ),
    );
  const problems = [
    ...lemmaClash.map((r) => `word "${r.lemma}" already exists as ${r.id}`),
    ...unitClash.map((r) => `unit ordinal ${r.ordinal} is taken by ${r.id}`),
  ];
  if (problems.length > 0) {
    throw new Error(`The showcase fixture cannot be applied here: ${problems.join('; ')}`);
  }
}

/**
 * Whether the newest snapshot differs from what the fixture says the lesson is — the
 * lesson's place, its items and its words, compared order-free. A lesson never
 * published is stale. This is what makes a re-run publish nothing.
 */
async function snapshotIsStale(db: Database, lesson: ShowcaseLesson): Promise<boolean> {
  const [newest] = await db
    .select({ payload: lessonVersions.payload })
    .from(lessonVersions)
    .where(eq(lessonVersions.lessonId, lesson.id))
    .orderBy(desc(lessonVersions.version))
    .limit(1);
  if (newest === undefined) return true;
  const snap = newest.payload as {
    readonly lesson?: Record<string, unknown>;
    readonly exercises?: readonly unknown[];
    readonly words?: readonly unknown[];
  };
  const want = fingerprint(
    {
      id: lesson.id,
      unitId: lesson.unitId,
      slug: lesson.slug,
      ordinal: lesson.ordinal,
      kind: lesson.kind,
    },
    lesson.items.map((i) => ({
      id: i.id,
      type: i.type,
      ordinal: i.ordinal,
      payload: i.payload,
      answerKey: i.answerKey,
      wordId: i.wordId,
      senseId: i.senseId,
      skillId: null,
    })),
    lesson.words,
  );
  const l = snap.lesson ?? {};
  const got = fingerprint(
    { id: l['id'], unitId: l['unitId'], slug: l['slug'], ordinal: l['ordinal'], kind: l['kind'] },
    snap.exercises ?? [],
    snap.words ?? [],
  );
  return want !== got;
}

function fingerprint(
  lesson: unknown,
  items: readonly unknown[],
  lessonWordRows: readonly unknown[],
): string {
  const set = (rows: readonly unknown[]): string[] => rows.map(canonicalJson).sort();
  return canonicalJson({ lesson, items: set(items), words: set(lessonWordRows) });
}

async function upsertTitle(
  db: Database,
  entityType: 'unit' | 'lesson',
  entityId: string,
  title: LocalisedText,
): Promise<void> {
  await upsertText(db, entityType, entityId, 'title', CONTENT_LOCALE.bn, title.bn);
  await upsertText(db, entityType, entityId, 'title', CONTENT_LOCALE.en, title.en);
}

async function upsertText(
  db: Database,
  entityType: string,
  entityId: string,
  field: string,
  locale: string,
  value: string,
): Promise<void> {
  await db
    .insert(translations)
    .values({ entityType, entityId, locale, field, value, status: 'live' })
    .onConflictDoUpdate({
      target: [
        translations.entityType,
        translations.entityId,
        translations.locale,
        translations.field,
      ],
      set: { value, status: 'live' },
    });
}

// ── review testing ───────────────────────────────────────────────────────────

/**
 * **Testing only.** Makes every reviewed, unsuspended card of one learner due at `atIso`,
 * so the review screen (T-030) has something to show without waiting days.
 *
 * This edits `srs_cards.due_at` without an `srs_reviews` row, which the product never
 * does (CLAUDE.md §5: append the review, then derive the card). The card's log still
 * replays to its real due date; this only moves the materialised one earlier. Cards
 * never reviewed (`last_review_at` null) are left alone. Returns how many changed.
 */
export async function makeCardsDue(db: Database, userId: string, atIso: string): Promise<number> {
  const rows = await db
    .update(srsCards)
    .set({ dueAt: atIso, updatedAt: sql`now()` })
    .where(
      and(
        eq(srsCards.userId, userId),
        isNull(srsCards.suspendedAt),
        isNotNull(srsCards.lastReviewAt),
      ),
    )
    .returning({ id: srsCards.id });
  return rows.length;
}

export interface LearnerWithCards {
  readonly id: string;
  readonly isGuest: boolean;
  readonly createdAt: string;
  readonly lastActiveAt: string | null;
  readonly cards: number;
}

/** The most recently active learners and their card counts — to find the phone's learner. */
export async function recentLearners(db: Database, limit: number): Promise<LearnerWithCards[]> {
  return db
    .select({
      id: users.id,
      isGuest: users.isGuest,
      createdAt: users.createdAt,
      lastActiveAt: users.lastActiveAt,
      cards: count(srsCards.id),
    })
    .from(users)
    .leftJoin(srsCards, eq(srsCards.userId, users.id))
    .where(isNull(users.deletedAt))
    .groupBy(users.id)
    .orderBy(desc(sql`coalesce(${users.lastActiveAt}, ${users.createdAt})`), asc(users.id))
    .limit(limit);
}
