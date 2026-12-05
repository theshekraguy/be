/**
 * The showcase placement form — a development placement test for a phone (T-022).
 *
 * **Not learner content**, for the same reason as the rest of the showcase fixture
 * (`seed/showcase.ts`): I6 requires a human to approve every item that reaches a
 * learner, and the real form is fifteen authored items still to be written. Without
 * any live `placement` exam, `POST /v1/assess/placement` answers `PLACEMENT_UNAVAILABLE`
 * and the app skips the test (AQ19), so a development database could never show it.
 *
 * Fifteen exam-only items, easy to hard, three per difficulty step (`20 §6.2`), every
 * one a type the server grades. Hand-written, original and simple.
 *
 * It is NOT part of `seedShowcase`: test suites run that in parallel against one
 * database, and a live placement exam appearing mid-run would race the placement
 * suite's "no form is live" case. `scripts/seed-showcase.ts` applies both.
 *
 * Idempotent: fixed UUIDv7-shaped ids (the `8200` group, apart from the showcase's
 * `8100`), upserts that set every field the fixture owns.
 */
import { sql } from 'drizzle-orm';
import { Exercise, ExerciseAnswerKey, type LocalisedText, type SkillKey } from '@boro/schemas';
import type { Database } from '../client.js';
import { examSectionPool, examSections, exams } from '../schema/assessment.js';
import { exercises } from '../schema/curriculum.js';
import type { ShowcaseAnswer } from './showcase.js';

const ID_PREFIX = '01932000-0000-7000-8200-';
const KIND = { exam: 1, section: 2, exercise: 3 } as const;

function pid(kind: number, n: number): string {
  return `${ID_PREFIX}${kind.toString(16).padStart(2, '0')}${n.toString(16).padStart(10, '0')}`;
}

export const SHOWCASE_PLACEMENT_IDS = {
  exam: pid(KIND.exam, 1),
  section: pid(KIND.section, 1),
} as const;

const SLUG = 'sc-placement';

/** The same instruction lines the showcase lessons use. */
const PROMPT = {
  mcqText: (gloss: string): LocalisedText => ({
    bn: `"${gloss}"-এর ইংরেজি কোনটি?`,
    en: `Which English word means "${gloss}"?`,
  }),
  fillBlank: { bn: 'খালি জায়গায় সঠিক শব্দটি বসাও', en: 'Fill in the blank' },
  typeTranslateEn: { bn: 'ইংরেজিতে লেখো', en: 'Write this in English' },
  wordForm: { bn: 'বন্ধনীর শব্দটির সঠিক রূপ লেখো', en: 'Write the correct form of the word' },
  errorCorrect: { bn: 'ভুলটি খুঁজে ঠিক করো', en: 'Find and fix the mistake' },
} as const;

interface Draft {
  readonly type: 'mcq_text' | 'fill_blank' | 'type_translate_en' | 'word_form' | 'error_correct';
  readonly skillKey: SkillKey;
  readonly fields: Record<string, unknown>;
  readonly key: {
    readonly correct: string;
    readonly alternates?: readonly string[];
    readonly span?: { readonly start: number; readonly end: number };
  };
  readonly answer: ShowcaseAnswer;
}

const LETTERS = ['a', 'b', 'c', 'd'] as const;

function mcq(gloss: string, options: readonly string[], correctIndex: number): Draft {
  const correct = LETTERS[correctIndex];
  if (correct === undefined || options[correctIndex] === undefined) {
    throw new Error(`placement: mcq "${gloss}" has no option ${correctIndex}`);
  }
  return {
    type: 'mcq_text',
    skillKey: 'vocabulary',
    fields: {
      prompt: PROMPT.mcqText(gloss),
      options: options.map((text, i) => ({ id: LETTERS[i] ?? `o${i}`, text })),
    },
    key: { correct },
    answer: { kind: 'option', optionId: correct },
  };
}

/** Tapped: the chip's text is the key, and the answer is the chip's id. */
function chips(template: string, options: readonly string[], correct: string): Draft {
  const rows = options.map((text, i) => ({ id: `c${i + 1}`, text }));
  const chip = rows.find((c) => c.text === correct);
  if (chip === undefined) throw new Error(`placement: "${template}" has no chip "${correct}"`);
  return {
    type: 'fill_blank',
    skillKey: 'grammar',
    fields: { prompt: PROMPT.fillBlank, template, chips: rows },
    key: { correct },
    answer: { kind: 'option', optionId: chip.id },
  };
}

function typeEn(sourceBn: string, correct: string, alternates: readonly string[] = []): Draft {
  return {
    type: 'type_translate_en',
    skillKey: 'vocabulary',
    fields: { prompt: PROMPT.typeTranslateEn, sourceBn },
    key: { correct, alternates },
    answer: { kind: 'text', text: correct },
  };
}

function form(template: string, lemma: string, correct: string): Draft {
  return {
    type: 'word_form',
    skillKey: 'grammar',
    fields: { prompt: PROMPT.wordForm, template, lemma },
    key: { correct },
    answer: { kind: 'text', text: correct },
  };
}

/** `wrong` must be whole words, once — the app's span picker selects whitespace tokens. */
function fix(
  sentence: string,
  wrong: string,
  correct: string,
  alternates: readonly string[] = [],
): Draft {
  const starts: number[] = [];
  for (let at = sentence.indexOf(wrong); at !== -1; at = sentence.indexOf(wrong, at + 1)) {
    const before = at === 0 ? ' ' : sentence[at - 1];
    const after = sentence[at + wrong.length] ?? ' ';
    if (before === ' ' && after === ' ') starts.push(at);
  }
  const start = starts[0];
  if (starts.length !== 1 || start === undefined) {
    throw new Error(`placement: "${sentence}" needs "${wrong}" once, as whole words`);
  }
  const span = { start, end: start + wrong.length };
  return {
    type: 'error_correct',
    skillKey: 'grammar',
    fields: { prompt: PROMPT.errorCorrect, sentence },
    key: { correct, alternates, span },
    answer: { kind: 'span_and_text', span, text: correct },
  };
}

/** Easy → hard, three per step: the order IS the form (`exercises.ordinal`). */
const DRAFTS: readonly Draft[] = [
  // 1 — everyday words
  mcq('বই', ['Bag', 'Book', 'Boat', 'Ball'], 1),
  mcq('পানি', ['Water', 'Winter', 'Window', 'Wall'], 0),
  mcq('লাল', ['Read', 'Bed', 'Red', 'Road'], 2),
  // 2 — be and simple present
  chips('She ___ a teacher.', ['am', 'is', 'are'], 'is'),
  chips('They ___ football every Friday.', ['plays', 'playing', 'play'], 'play'),
  chips('There ___ two cats on the roof.', ['is', 'are', 'am'], 'are'),
  // 3 — writing a word from its meaning
  typeEn('সকাল', 'morning'),
  typeEn('বন্ধু', 'friend', ['a friend']),
  typeEn('হাসপাতাল', 'hospital', ['a hospital']),
  // 4 — word forms
  form("Yesterday we ___ to Cox's Bazar.", 'go', 'went'),
  form('This road is ___ than that one.', 'narrow', 'narrower'),
  form('He has already ___ his homework.', 'finish', 'finished'),
  // 5 — common Bangladeshi-English mistakes
  fix("She don't like cold tea.", "don't", "doesn't", ['does not']),
  fix('I am living in Dhaka since 2019.', 'am living', 'have been living', ['have lived']),
  fix('If it will rain tomorrow, we will stay home.', 'will rain', 'rains'),
];

export interface ShowcasePlacementItem {
  readonly id: string;
  readonly ordinal: number;
  readonly type: Draft['type'];
  readonly payload: Record<string, unknown>;
  readonly answerKey: Record<string, unknown>;
  readonly answer: ShowcaseAnswer;
}

let cached: readonly ShowcasePlacementItem[] | null = null;

/** The form with its ids, every item parsed against `Exercise` and `ExerciseAnswerKey`. */
export function showcasePlacementPlan(): readonly ShowcasePlacementItem[] {
  if (cached !== null) return cached;
  cached = DRAFTS.map((draft, i): ShowcasePlacementItem => {
    const id = pid(KIND.exercise, i + 1);
    const payload = { skillKey: draft.skillKey, ...draft.fields };
    const answerKey = {
      exerciseId: id,
      type: draft.type,
      correct: draft.key.correct,
      alternates: draft.key.alternates ?? [],
      ...(draft.key.span !== undefined ? { span: draft.key.span } : {}),
    };
    Exercise.parse({ ...payload, id, type: draft.type });
    ExerciseAnswerKey.parse(answerKey);
    return { id, ordinal: i + 1, type: draft.type, payload, answerKey, answer: draft.answer };
  });
  return cached;
}

/**
 * Applies the form: the exam, its one section, the items and the pool. `status` is for
 * tests, which must not leave a live placement exam behind (see the file comment).
 */
export async function seedShowcasePlacement(
  db: Database,
  opts: { readonly status?: 'live' | 'draft' } = {},
): Promise<{ readonly examId: string; readonly items: number }> {
  const status = opts.status ?? 'live';
  const plan = showcasePlacementPlan();
  const exam = {
    slug: SLUG,
    kind: 'placement',
    band: 'beginner' as const,
    titleKey: 'exam.placement',
    status,
  };
  await db
    .insert(exams)
    .values({ id: SHOWCASE_PLACEMENT_IDS.exam, ...exam })
    .onConflictDoUpdate({ target: exams.id, set: exam });
  const section = {
    examId: SHOWCASE_PLACEMENT_IDS.exam,
    ordinal: 1,
    skillKey: 'vocabulary',
    itemCount: plan.length,
  };
  await db
    .insert(examSections)
    .values({ id: SHOWCASE_PLACEMENT_IDS.section, ...section })
    .onConflictDoUpdate({ target: examSections.id, set: section });

  for (const item of plan) {
    const fields = {
      lessonId: null,
      type: item.type,
      ordinal: item.ordinal,
      payload: item.payload,
      answerKey: item.answerKey,
      isExamOnly: true,
      status: 'live' as const,
    };
    await db
      .insert(exercises)
      .values({ id: item.id, ...fields })
      .onConflictDoUpdate({ target: exercises.id, set: { ...fields, updatedAt: sql`now()` } });
    await db
      .insert(examSectionPool)
      .values({ examSectionId: SHOWCASE_PLACEMENT_IDS.section, exerciseId: item.id })
      .onConflictDoNothing();
  }
  return { examId: SHOWCASE_PLACEMENT_IDS.exam, items: plan.length };
}
