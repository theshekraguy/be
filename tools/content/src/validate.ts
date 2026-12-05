import { Cefr } from '@boro/schemas';
import { EXAMPLE_MAX_WORDS, MNEMONIC_MAX_CHARS, VALIDATE_SAMPLE_LIMIT } from './constants.js';
import { noAudio, type AudioLookup, type GeneratedExercise } from './generate.js';
import { lemmaPattern } from './patterns.js';
import { hasForeignScript } from './script.js';
import { allGlosses, glossKey, type WordRecord } from './word.js';

/**
 * Stage 8 (`21 §9`): the content linter. **Blocking** — every rule fails the build, none
 * warns. Each rule is a pure check over the word records and the generated exercises;
 * `08-validate.ts` exits non-zero when any finds anything.
 */

export interface ValidateInput {
  readonly words: readonly WordRecord[];
  readonly exercises: readonly GeneratedExercise[];
  /** What `06-audio` produced (T-015). Today nothing: the audio rule fails every word. */
  readonly audioFor: AudioLookup;
  /** The forbidden-term list (`FORBIDDEN_TERMS_FILE`); empty means none was supplied. */
  readonly forbiddenTerms: readonly string[];
}

export interface Finding {
  readonly rule: RuleId;
  /** What failed: `lemma`, `lemma#s1`, `lemma#s1.e2`, `lemma#s1.m3`, or an exercise slug. */
  readonly subject: string;
  /** A stable machine code, never prose (the report is for us, I1). */
  readonly detail: string;
}

export const RULE_IDS = [
  'word-has-sense',
  'sense-two-glosses',
  'sense-two-examples',
  'example-max-words',
  'ipa-us',
  'cefr',
  'pack-membership',
  'mnemonic-present',
  'mnemonic-max-length',
  'mnemonic-unique',
  'audio-exists',
  'reviewed',
  'bangla-nfc',
  'bangla-danda',
  'forbidden-terms',
  'lemma-unique',
  'answer-key-sane',
  'distractors-not-valid',
] as const;
export type RuleId = (typeof RULE_IDS)[number];

export interface ContentRule {
  readonly id: RuleId;
  /** `21 §9`, verbatim. */
  readonly text: string;
  readonly check: (input: ValidateInput) => Finding[];
}

type Sense = WordRecord['senses'][number];

const senseRef = (w: WordRecord, i: number): string => `${w.lemma}#s${i + 1}`;

function perSense(
  input: ValidateInput,
  rule: RuleId,
  check: (sense: Sense, word: WordRecord, i: number) => readonly string[],
): Finding[] {
  return input.words.flatMap((w) =>
    w.senses.flatMap((s, i) =>
      check(s, w, i).map((detail) => ({ rule, subject: senseRef(w, i), detail })),
    ),
  );
}

function perWord(
  input: ValidateInput,
  rule: RuleId,
  check: (word: WordRecord) => readonly string[],
): Finding[] {
  return input.words.flatMap((w) => check(w).map((detail) => ({ rule, subject: w.lemma, detail })));
}

/** Every Bangla string on a sense, with where it sits. */
function banglaStrings(sense: Sense): { at: string; text: string; prose: boolean }[] {
  return [
    ...sense.glossBn.map((text, k) => ({ at: `g${k + 1}`, text, prose: false })),
    ...sense.examples.map((e, k) => ({ at: `e${k + 1}`, text: e.bn, prose: true })),
    ...sense.mnemonic.candidates.map((text, k) => ({ at: `m${k + 1}`, text, prose: false })),
    ...(sense.bdErrorNote === null ? [] : [{ at: 'note', text: sense.bdErrorNote, prose: true }]),
  ];
}

/** Every English string on a word. */
function englishStrings(word: WordRecord): { at: string; text: string }[] {
  return [
    { at: 'lemma', text: word.lemma },
    ...(word.defSimpleEn === null ? [] : [{ at: 'def', text: word.defSimpleEn }]),
    ...word.wordFamily.map((f, k) => ({ at: `family${k + 1}`, text: f })),
    ...word.senses.flatMap((s, i) => [
      ...s.examples.map((e, k) => ({ at: `s${i + 1}.e${k + 1}`, text: e.en })),
      ...s.collocations.map((c, k) => ({ at: `s${i + 1}.c${k + 1}`, text: c })),
    ]),
  ];
}

const ZERO_WIDTH = /[‌‍]/gu;
const BENGALI = /[ঀ-৿]/u;

/**
 * A ZWNJ/ZWJ is "stray" unless it sits between two Bengali-block characters, where it
 * legitimately shapes a conjunct (র‍্য uses ZWJ). Anywhere else it is invisible noise that
 * breaks search, matching and the `fuzzy_bn` scorer.
 */
export function hasStrayJoiner(text: string): boolean {
  for (const m of text.matchAll(ZERO_WIDTH)) {
    const before = text.charAt(m.index - 1);
    const after = text.charAt(m.index + 1);
    if (!BENGALI.test(before) || !BENGALI.test(after)) return true;
  }
  return false;
}

/**
 * "Bangla prose ends with দাড়ি, not a period." Prose is an example translation or a
 * BD-error note. A question or exclamation keeps its own mark (Bangla uses ? and !);
 * closing quotes and brackets after the mark are ignored.
 */
export function endsLikeBanglaProse(text: string): boolean {
  const trimmed = text.trim().replace(/["'”’)\]]+$/u, '');
  return /[।?!]$/u.test(trimmed);
}

function forbiddenMatcher(term: string): RegExp {
  // English terms match as whole words; Bangla attaches suffixes, so a substring is right.
  return /[A-Za-z]/.test(term)
    ? lemmaPattern(term, 'iu')
    : new RegExp(term.normalize('NFC').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'u');
}

function optionTextKey(text: string): string {
  return text.normalize('NFC').trim().toLowerCase();
}

/** Ids and display texts of an exercise's choices, by list. `tile` texts may repeat. */
function choiceLists(
  ex: GeneratedExercise['exercise'],
): { name: string; ids: string[]; texts: string[] | null }[] {
  const texts = (list: readonly { text?: string; textBn?: string }[]): string[] =>
    list.map((o) => o.text ?? o.textBn ?? '');
  switch (ex.type) {
    case 'mcq_text':
    case 'mcq_audio':
      return [{ name: 'options', ids: ex.options.map((o) => o.id), texts: texts(ex.options) }];
    case 'match_pairs':
      return [
        { name: 'left', ids: ex.left.map((o) => o.id), texts: texts(ex.left) },
        { name: 'right', ids: ex.right.map((o) => o.id), texts: texts(ex.right) },
      ];
    case 'fill_blank':
      return ex.chips === undefined
        ? []
        : [{ name: 'chips', ids: ex.chips.map((c) => c.id), texts: texts(ex.chips) }];
    case 'tap_build':
      return [{ name: 'tiles', ids: ex.tiles.map((t) => t.id), texts: null }];
    default:
      return [];
  }
}

function duplicates(values: readonly string[]): boolean {
  return new Set(values).size !== values.length;
}

/** `21 §9` rule 17: a key that names something, and choices that are all different. */
export function answerKeyProblems(item: GeneratedExercise): string[] {
  const ex = item.exercise;
  const key = item.answerKey;
  const out: string[] = [];
  const correct = Array.isArray(key.correct) ? key.correct : [key.correct];
  const blank = correct.length === 0 || correct.some((c) => c.trim().length === 0);
  if (ex.type === 'match_pairs') {
    if (key.pairs === undefined || Object.keys(key.pairs).length === 0) out.push('no-pairs');
  } else if (blank) {
    out.push('blank-correct');
  }
  for (const list of choiceLists(ex)) {
    if (duplicates(list.ids)) out.push(`duplicate-id:${list.name}`);
    if (list.texts !== null && duplicates(list.texts.map(optionTextKey))) {
      out.push(`duplicate-option:${list.name}`);
    }
  }
  const ids = new Set(choiceLists(ex).flatMap((l) => l.ids));
  if ((ex.type === 'mcq_text' || ex.type === 'mcq_audio') && !ids.has(String(key.correct))) {
    out.push('correct-not-an-option');
  }
  if (ex.type === 'tap_build' && !correct.every((c) => ids.has(c))) out.push('correct-not-a-tile');
  if (ex.type === 'fill_blank' && ex.chips !== undefined) {
    if (!ex.chips.some((c) => c.text === key.correct)) out.push('correct-not-a-chip');
  }
  if (ex.type === 'match_pairs' && key.pairs !== undefined) {
    const pairs = Object.entries(key.pairs);
    if (!pairs.every(([l, r]) => ids.has(l) && ids.has(r))) out.push('pair-not-an-option');
  }
  return out;
}

/**
 * `21 §9` rule 18, checked against ALL senses of the prompt word (`09 §5.1`): a
 * distractor shown as an English word must share no Bangla gloss with it; one shown as a
 * Bangla gloss must not be any of its glosses; and on a `match_pairs` board no gloss may
 * fit a second word. A word the set does not know cannot be checked, so it fails.
 */
export function invalidDistractors(
  item: GeneratedExercise,
  byLemma: ReadonlyMap<string, WordRecord>,
): string[] {
  const word = byLemma.get(item.lemma);
  if (word === undefined) return ['unknown-lemma'];
  const glosses = allGlosses(word);
  const ex = item.exercise;
  const key = item.answerKey;
  const out: string[] = [];
  const checkWord = (shown: string): void => {
    const other = byLemma.get(shown) ?? byLemma.get(shown.toLowerCase());
    if (other === undefined) out.push(`unknown-word:${shown}`);
    else if (other.lemma.toLowerCase() === word.lemma.toLowerCase()) out.push(`is-answer:${shown}`);
    else if ([...allGlosses(other)].some((g) => glosses.has(g))) out.push(`shares-gloss:${shown}`);
  };
  if (ex.type === 'mcq_text') {
    for (const o of ex.options) if (o.id !== key.correct) checkWord(o.text ?? '');
  } else if (ex.type === 'mcq_audio') {
    for (const o of ex.options) {
      if (o.id !== key.correct && glosses.has(glossKey(o.textBn ?? ''))) {
        out.push(`is-a-gloss:${o.textBn ?? ''}`);
      }
    }
  } else if (ex.type === 'fill_blank' && ex.chips !== undefined) {
    for (const c of ex.chips) if (c.text !== key.correct) checkWord(c.text);
  } else if (ex.type === 'match_pairs' && key.pairs !== undefined) {
    const right = new Map(ex.right.map((r) => [r.id, glossKey(r.textBn ?? r.text ?? '')]));
    for (const left of ex.left) {
      const leftWord = byLemma.get(left.text ?? '');
      if (leftWord === undefined) {
        out.push(`unknown-word:${left.text ?? ''}`);
        continue;
      }
      const own = allGlosses(leftWord);
      for (const [l, r] of Object.entries(key.pairs)) {
        if (l !== left.id && own.has(right.get(r) ?? ''))
          out.push(`ambiguous-pair:${left.text ?? ''}`);
      }
    }
  }
  return out;
}

/** `21 §9`, in its order, each text verbatim. */
export const CONTENT_RULES: readonly ContentRule[] = [
  {
    id: 'word-has-sense',
    text: 'every word has >=1 sense',
    check: (input) =>
      perWord(input, 'word-has-sense', (w) => (w.senses.length >= 1 ? [] : ['no-sense'])),
  },
  {
    id: 'sense-two-glosses',
    text: 'every sense has >=2 Bangla glosses',
    check: (input) =>
      perSense(input, 'sense-two-glosses', (s) => {
        const n = s.glossBn.filter((g) => g.trim().length > 0).length;
        return n >= 2 ? [] : [`glosses:${n}`];
      }),
  },
  {
    id: 'sense-two-examples',
    text: 'every sense has >=2 examples, each with en AND bn',
    check: (input) =>
      perSense(input, 'sense-two-examples', (s) => {
        const out = s.examples.length >= 2 ? [] : [`examples:${s.examples.length}`];
        s.examples.forEach((e, k) => {
          if (e.en.trim().length === 0) out.push(`e${k + 1}:no-en`);
          if (e.bn.trim().length === 0) out.push(`e${k + 1}:no-bn`);
        });
        return out;
      }),
  },
  {
    id: 'example-max-words',
    text: 'every example en is <= 14 words',
    check: (input) =>
      perSense(input, 'example-max-words', (s) =>
        s.examples.flatMap((e, k) => {
          const n = e.en
            .trim()
            .split(/\s+/)
            .filter((t) => t.length > 0).length;
          return n <= EXAMPLE_MAX_WORDS ? [] : [`e${k + 1}:words:${n}`];
        }),
      ),
  },
  {
    id: 'ipa-us',
    text: 'ipaUs present and non-empty',
    check: (input) =>
      perWord(input, 'ipa-us', (w) => ((w.ipaUs ?? '').trim().length > 0 ? [] : ['missing'])),
  },
  {
    id: 'cefr',
    text: 'cefr present and in the allowed enum',
    check: (input) =>
      perWord(input, 'cefr', (w) => (Cefr.safeParse(w.cefrjLevel).success ? [] : ['missing'])),
  },
  {
    id: 'pack-membership',
    text: 'at least one pack membership',
    check: (input) =>
      perWord(input, 'pack-membership', (w) => (w.packs.length > 0 ? [] : ['none'])),
  },
  {
    id: 'mnemonic-present',
    text: 'mnemonic present OR technique === "direct_map" OR needed === false',
    check: (input) =>
      perSense(input, 'mnemonic-present', (s, w, i) => {
        const picked = (w.review?.mnemonicPicks[i] ?? null) !== null;
        return picked || s.mnemonic.technique === 'direct_map' || !s.mnemonic.needed
          ? []
          : ['not-picked'];
      }),
  },
  {
    id: 'mnemonic-max-length',
    text: 'no mnemonic longer than 160 characters',
    check: (input) =>
      perSense(input, 'mnemonic-max-length', (s) =>
        s.mnemonic.candidates.flatMap((c, k) => {
          const n = [...c].length;
          return n <= MNEMONIC_MAX_CHARS ? [] : [`m${k + 1}:chars:${n}`];
        }),
      ),
  },
  {
    id: 'mnemonic-unique',
    text: 'no duplicate mnemonic body across the whole set (exact match)',
    check: (input) => {
      const first = new Map<string, string>();
      const out: Finding[] = [];
      for (const w of input.words) {
        w.senses.forEach((s, i) => {
          s.mnemonic.candidates.forEach((c, k) => {
            const at = `${senseRef(w, i)}.m${k + 1}`;
            const seen = first.get(c);
            if (seen === undefined) first.set(c, at);
            else out.push({ rule: 'mnemonic-unique', subject: at, detail: `duplicate-of:${seen}` });
          });
        });
      }
      return out;
    },
  },
  {
    id: 'audio-exists',
    text: 'audio asset exists on R2 for the word and for every example',
    check: (input) =>
      perWord(input, 'audio-exists', (w) => [
        ...(input.audioFor({ kind: 'word', lemma: w.lemma }) === undefined ? ['word'] : []),
        ...w.senses.flatMap((s, i) =>
          s.examples.flatMap((e, k) =>
            input.audioFor({ kind: 'example', text: e.en }) === undefined
              ? [`s${i + 1}.e${k + 1}`]
              : [],
          ),
        ),
      ]),
  },
  {
    id: 'reviewed',
    text: 'reviewedAt is set — nothing unreviewed may load',
    check: (input) => perWord(input, 'reviewed', (w) => (w.review === null ? ['unreviewed'] : [])),
  },
  {
    id: 'bangla-nfc',
    text: 'Bangla text is NFC-normalised, contains no stray ZWNJ/ZWJ and no letters from another script',
    check: (input) =>
      perSense(input, 'bangla-nfc', (s) =>
        banglaStrings(s).flatMap(({ at, text }) => [
          ...(text === text.normalize('NFC') ? [] : [`${at}:not-nfc`]),
          ...(hasStrayJoiner(text) ? [`${at}:stray-joiner`] : []),
          ...(hasForeignScript(text) ? [`${at}:foreign-script`] : []),
        ]),
      ),
  },
  {
    id: 'bangla-danda',
    text: 'Bangla prose ends with দাড়ি, not a period',
    check: (input) =>
      perSense(input, 'bangla-danda', (s) =>
        banglaStrings(s)
          .filter((b) => b.prose && !endsLikeBanglaProse(b.text))
          .map((b) => `${b.at}:no-danda`),
      ),
  },
  {
    id: 'forbidden-terms',
    text: 'forbidden-term scan passes on every Bangla and English string',
    check: (input) => {
      const terms = input.forbiddenTerms.map((t) => t.trim()).filter((t) => t.length > 0);
      if (terms.length === 0)
        return [{ rule: 'forbidden-terms', subject: '*', detail: 'no-term-list' }];
      const matchers = terms.map((t) => ({ term: t, re: forbiddenMatcher(t) }));
      return perWord(input, 'forbidden-terms', (w) => {
        const strings = [
          ...englishStrings(w),
          ...w.senses.flatMap((s, i) =>
            banglaStrings(s).map((b) => ({
              at: `s${i + 1}.${b.at}`,
              text: b.text.normalize('NFC'),
            })),
          ),
        ];
        return strings.flatMap(({ at, text }) =>
          matchers.filter(({ re }) => re.test(text)).map(({ term }) => `${at}:${term}`),
        );
      });
    },
  },
  {
    id: 'lemma-unique',
    text: 'no lemma appears twice',
    check: (input) => {
      const seen = new Set<string>();
      const out: Finding[] = [];
      for (const w of input.words) {
        if (seen.has(w.lemma))
          out.push({ rule: 'lemma-unique', subject: w.lemma, detail: 'duplicate' });
        seen.add(w.lemma);
      }
      return out;
    },
  },
  {
    id: 'answer-key-sane',
    text: 'exercise answer_key is non-empty and no option is duplicated',
    check: (input) =>
      input.exercises.flatMap((item) =>
        answerKeyProblems(item).map((detail) => ({
          rule: 'answer-key-sane' as const,
          subject: item.slug,
          detail,
        })),
      ),
  },
  {
    id: 'distractors-not-valid',
    text: 'exercise distractors are not valid answers in any sense of the prompt',
    check: (input) => {
      const byLemma = new Map(input.words.map((w) => [w.lemma, w]));
      return input.exercises.flatMap((item) =>
        invalidDistractors(item, byLemma).map((detail) => ({
          rule: 'distractors-not-valid' as const,
          subject: item.slug,
          detail,
        })),
      );
    },
  },
];

export interface RuleResult {
  readonly text: string;
  readonly failures: number;
  /** The first `VALIDATE_SAMPLE_LIMIT` findings. */
  readonly sample: readonly Omit<Finding, 'rule'>[];
}

export interface ValidateReport {
  readonly passed: boolean;
  readonly words: number;
  readonly exercises: number;
  readonly failures: number;
  readonly rules: Record<RuleId, RuleResult>;
}

export function validateContent(input: Partial<ValidateInput> & Pick<ValidateInput, 'words'>): {
  findings: Finding[];
  report: ValidateReport;
} {
  const full: ValidateInput = {
    exercises: [],
    audioFor: noAudio,
    forbiddenTerms: [],
    ...input,
  };
  const findings: Finding[] = [];
  const rules = {} as Record<RuleId, RuleResult>;
  for (const rule of CONTENT_RULES) {
    const found = rule.check(full);
    findings.push(...found);
    rules[rule.id] = {
      text: rule.text,
      failures: found.length,
      sample: found
        .slice(0, VALIDATE_SAMPLE_LIMIT)
        .map(({ subject, detail }) => ({ subject, detail })),
    };
  }
  return {
    findings,
    report: {
      passed: findings.length === 0,
      words: full.words.length,
      exercises: full.exercises.length,
      failures: findings.length,
      rules,
    },
  };
}

/** `FORBIDDEN_TERMS_FILE`'s format: one term per line, blank lines and `#` comments ignored. */
export function parseTermList(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/u, '').trim())
    .filter((line) => line.length > 0);
}
