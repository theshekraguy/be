/**
 * The pure half of an exercise: what the learner composed, as the server grades
 * it, and what to show them when they miss.
 *
 * Component state stays in the screen. This file imports no React and no device
 * module, so the mappings can be tested in Node.
 */
import type {
  CompleteSessionRequest,
  Exercise,
  SkillKey,
  SubmitAnswerRequest,
  SubmittedAnswer,
} from '@boro/schemas';

/**
 * `SubmitAnswerRequest.elapsedMs` rejects anything above ten minutes. A screen
 * left in the background would otherwise 422 on check. The cap is the contract's.
 */
export const MAX_ELAPSED_MS = 600_000;

/** A gap's draft. The same two shapes `BlankInput` reports; kept here so this file does not import `@boro/ui`. */
export type BlankDraft =
  { readonly kind: 'text'; readonly text: string } | { readonly kind: 'chip'; readonly id: string };

/**
 * What the learner has composed, before it is an answer. `null` fields mean
 * "not ready to check" — an empty tray, an unfinished grid, a blank gap.
 */
export type AnswerDraft =
  | { readonly type: 'mcq_text' | 'mcq_audio'; readonly optionId: string | null }
  | { readonly type: 'tap_build'; readonly tokenIds: readonly string[] }
  | {
      readonly type: 'match_pairs';
      readonly pairs: Readonly<Record<string, string>>;
      readonly leftCount: number;
    }
  | { readonly type: 'fill_blank'; readonly value: BlankDraft | null }
  | { readonly type: 'type_translate_en' | 'word_form' | 'mnemonic_recall'; readonly text: string }
  | { readonly type: 'dictation'; readonly text: string; readonly plays: number }
  | {
      readonly type: 'error_correct';
      readonly span: { readonly start: number; readonly end: number } | null;
      readonly text: string;
    }
  | { readonly type: 'unsupported' };

/**
 * An empty draft for one exercise. The parent remounts per attempt, so this is
 * the only reset. A type this screen cannot draw stays `unsupported`.
 */
export function initialDraft(exercise: Exercise): AnswerDraft {
  switch (exercise.type) {
    case 'mcq_text':
    case 'mcq_audio':
      return { type: exercise.type, optionId: null };
    case 'tap_build':
      return { type: 'tap_build', tokenIds: [] };
    case 'match_pairs':
      return { type: 'match_pairs', pairs: {}, leftCount: exercise.left.length };
    case 'fill_blank':
      return { type: 'fill_blank', value: null };
    case 'type_translate_en':
      return { type: 'type_translate_en', text: '' };
    case 'word_form':
      return { type: 'word_form', text: '' };
    case 'mnemonic_recall':
      return { type: 'mnemonic_recall', text: '' };
    case 'dictation':
      return { type: 'dictation', text: '', plays: 0 };
    case 'error_correct':
      return { type: 'error_correct', span: null, text: '' };
    default:
      return { type: 'unsupported' };
  }
}

/** The lemma in brackets, beside the gap: `She ___ (go) home.` */
export function wordFormTemplate(template: string, lemma: string): string {
  const gap = '___';
  const at = template.indexOf(gap);
  const beside = ` (${lemma})`;
  if (at === -1) return `${template}${beside}`;
  const insertAt = at + gap.length;
  return `${template.slice(0, insertAt)}${beside}${template.slice(insertAt)}`;
}

/** A dictation clip may start while the learner is still under `maxReplays`. */
export function replayOpen(plays: number, maxReplays: number): boolean {
  return plays < maxReplays;
}

/**
 * One play, counted when it starts. Returns null once the cap is reached so a
 * late press cannot push the draft past `maxReplays`. The typed text is kept.
 */
export function noteDictationPlay(
  draft: Extract<AnswerDraft, { readonly type: 'dictation' }>,
  maxReplays: number,
): Extract<AnswerDraft, { readonly type: 'dictation' }> | null {
  if (!replayOpen(draft.plays, maxReplays)) return null;
  return { type: 'dictation', text: draft.text, plays: draft.plays + 1 };
}

function textAnswer(text: string): { readonly kind: 'text'; readonly text: string } | null {
  if (text.trim().length === 0) return null;
  return { kind: 'text', text };
}

/**
 * Component state → `SubmittedAnswer`.
 *
 * Option chip → `{ kind: 'option' }`. Tile ids → `{ kind: 'sequence' }`.
 * A finished grid → `{ kind: 'pairs' }`. Typed text → `{ kind: 'text' }`.
 * A gap chip → `{ kind: 'option' }` because the server resolves chip ids (P50).
 * `error_correct` → `{ kind: 'span_and_text' }` once both a span and text exist.
 * Returns null while the draft cannot be checked yet. Whitespace-only text is empty.
 */
export function toSubmittedAnswer(draft: AnswerDraft): SubmittedAnswer | null {
  switch (draft.type) {
    case 'mcq_text':
    case 'mcq_audio':
      return draft.optionId === null ? null : { kind: 'option', optionId: draft.optionId };
    case 'tap_build':
      return draft.tokenIds.length === 0
        ? null
        : { kind: 'sequence', tokenIds: [...draft.tokenIds] };
    case 'match_pairs': {
      // A partial grid is graded wrong (`07 §3.2`). Hold it until every left item has a pair.
      if (draft.leftCount <= 0) return null;
      if (Object.keys(draft.pairs).length !== draft.leftCount) return null;
      return { kind: 'pairs', pairs: { ...draft.pairs } };
    }
    case 'fill_blank': {
      const value = draft.value;
      if (value === null) return null;
      if (value.kind === 'chip') return { kind: 'option', optionId: value.id };
      return textAnswer(value.text);
    }
    case 'type_translate_en':
    case 'word_form':
    case 'mnemonic_recall':
    case 'dictation':
      return textAnswer(draft.text);
    case 'error_correct': {
      const span = draft.span;
      if (span === null || span.end <= span.start) return null;
      const text = textAnswer(draft.text);
      if (text === null) return null;
      return { kind: 'span_and_text', span: { start: span.start, end: span.end }, text: text.text };
    }
    case 'unsupported':
      return null;
  }
}

export interface Labelled {
  readonly id: string;
  readonly text?: string;
  readonly textBn?: string;
}

/**
 * The words on a chip or a tile.
 *
 * `mcq_text` carries `text`. A match column often carries only `textBn`. When a
 * row has both, `text` wins — the seeded items never set both.
 * TODO(spec): which field wins when an option has text and textBn.
 */
export function optionLabel(option: Labelled): string | null {
  if (option.text !== undefined && option.text.length > 0) return option.text;
  if (option.textBn !== undefined && option.textBn.length > 0) return option.textBn;
  return null;
}

export interface ExpectedSource {
  readonly type: string;
  readonly options?: readonly Labelled[];
  readonly tiles?: readonly { readonly id: string; readonly text: string }[];
  readonly chips?: readonly { readonly id: string; readonly text: string }[];
  readonly left?: readonly Labelled[];
  readonly right?: readonly Labelled[];
}

/**
 * The learner-facing form of `expected`. The server sends ids (or, for a typed
 * gap, the text itself). An id we cannot resolve is shown as the server sent it.
 *
 * `match_pairs` still arrives as `[]`: `expected` is `key.correct` (P50). The
 * pairs are `expectedPairs` — `expectedPairsLabel` turns those into the line.
 * An empty list has nothing to show.
 *
 * A typed answer, and an `error_correct` replacement, arrive as text. A string
 * that is not an id is shown as the server sent it.
 */
export function expectedLabel(
  source: ExpectedSource,
  expected: string | readonly string[] | undefined,
): string | null {
  if (expected === undefined) return null;
  const ids = typeof expected === 'string' ? [expected] : [...expected];
  if (ids.length === 0) return null;
  const labels = ids.map((id) => resolveExpected(id, source));
  return labels.join(source.type === 'tap_build' ? ' ' : ', ');
}

/** How one pair the learner made compares with the key. */
export type PairVerdict = 'correct' | 'wrong';

/**
 * Left id → correct or wrong. Undefined when the server sent no pairs, which
 * is every right answer and every type that is not `match_pairs` (P71).
 */
export function pairVerdicts(
  made: Readonly<Record<string, string>>,
  expected: Readonly<Record<string, string>> | undefined,
): Readonly<Record<string, PairVerdict>> | undefined {
  if (expected === undefined) return undefined;
  const verdicts: Record<string, PairVerdict> = {};
  for (const [left, right] of Object.entries(made)) {
    verdicts[left] = expected[left] === right ? 'correct' : 'wrong';
  }
  return verdicts;
}

/**
 * En dash, with the spaces the Mistake Ledger puts around it (`mistake-display`).
 * Pairs then join with `, `, so the phone and the ledger read the same line.
 */
const PAIR_GAP = ' \u2013 ';

/**
 * "fish – মাছ, rice – ভাত". Built from the exercise's own labels. Null when
 * there are no pairs, so the feedback card omits the line.
 */
export function expectedPairsLabel(
  source: ExpectedSource,
  pairs: Readonly<Record<string, string>> | undefined,
): string | null {
  if (pairs === undefined) return null;
  const parts = Object.entries(pairs).map(
    ([left, right]) =>
      `${resolveExpected(left, source)}${PAIR_GAP}${resolveExpected(right, source)}`,
  );
  if (parts.length === 0) return null;
  return parts.join(', ');
}

/**
 * What the feedback card names after a miss. Pairs win when the server sent
 * them; otherwise the `expected` ids. Null when there is nothing to show.
 */
export function revealedAnswerLabel(
  source: ExpectedSource,
  graded: {
    readonly expected?: string | readonly string[];
    readonly expectedPairs?: Readonly<Record<string, string>>;
  },
): string | null {
  const pairs = expectedPairsLabel(source, graded.expectedPairs);
  if (pairs !== null) return pairs;
  return expectedLabel(source, graded.expected);
}

function resolveExpected(id: string, source: ExpectedSource): string {
  const pools: readonly (readonly Labelled[])[] = [
    source.options ?? [],
    source.tiles ?? [],
    source.chips ?? [],
    source.left ?? [],
    source.right ?? [],
  ];
  for (const pool of pools) {
    const found = pool.find((item) => item.id === id);
    if (found === undefined) continue;
    const label = optionLabel(found);
    if (label !== null) return label;
  }
  return id;
}

/** How a chip looks once the server has graded, or while it is only selected. */
export type ChipMark = 'default' | 'selected' | 'correct' | 'wrong' | 'disabled';

export function optionChipState(
  optionId: string,
  selectedId: string | null,
  settled: { readonly correct: boolean; readonly expected?: string | readonly string[] } | null,
): ChipMark {
  if (settled === null) return optionId === selectedId ? 'selected' : 'default';
  const expectedIds =
    settled.expected === undefined
      ? []
      : typeof settled.expected === 'string'
        ? [settled.expected]
        : settled.expected;
  if (settled.correct && optionId === selectedId) return 'correct';
  if (!settled.correct && expectedIds.includes(optionId)) return 'correct';
  if (!settled.correct && optionId === selectedId) return 'wrong';
  return 'disabled';
}

/** Wall-clock elapsed, clamped into the range the answer contract accepts. */
export function elapsedMs(startedAt: number, now: number): number {
  const raw = Math.round(now - startedAt);
  if (!Number.isFinite(raw) || raw < 0) return 0;
  if (raw > MAX_ELAPSED_MS) return MAX_ELAPSED_MS;
  return raw;
}

/** The answer body. `usedHint` and `usedExplain` stay false: this task has no hint and no explain sheet. */
export function answerRequest(input: {
  readonly itemId: string;
  readonly answer: SubmittedAnswer;
  readonly elapsedMs: number;
  readonly attemptNo: number;
  readonly clientTs: string;
  readonly tzOffsetMinutes: number;
}): SubmitAnswerRequest {
  return {
    itemId: input.itemId,
    answer: input.answer,
    elapsedMs: input.elapsedMs,
    attemptNo: input.attemptNo,
    usedHint: false,
    usedExplain: false,
    clientTs: input.clientTs,
    tzOffsetMinutes: input.tzOffsetMinutes,
  };
}

export interface SolvedAttempt {
  readonly attempts: number;
  readonly elapsedMs: number;
}

/**
 * The `complete` summary, in the queue's original order. Null when any queued
 * item was never solved — the server would refuse the call (P37), and a partial
 * summary must not be sent under a key we then have to reuse.
 */
export function completionBody(
  items: readonly { readonly itemId: string; readonly skillKey: SkillKey }[],
  solved: ReadonlyMap<string, SolvedAttempt>,
  clientCompletedAt: string,
  tzOffsetMinutes: number,
): CompleteSessionRequest | null {
  if (items.length === 0) return null;
  const answers = [];
  for (const item of items) {
    const row = solved.get(item.itemId);
    if (row === undefined) return null;
    answers.push({
      itemId: item.itemId,
      correct: true as const,
      attempts: row.attempts,
      elapsedMs: row.elapsedMs,
      skillKey: item.skillKey,
    });
  }
  return { clientCompletedAt, tzOffsetMinutes, answers };
}

/** The right/wrong cue a screen plays once per graded answer (`useGradeCue`, `24 §5` P113). */
export type GradeCue = 'correct' | 'wrong';

/**
 * The cue for `graded`, or null when there is nothing new to announce: no grade yet,
 * or the same response object that was already announced (a re-render).
 */
export function gradeCue(
  graded: { readonly correct: boolean } | undefined,
  announced: object | undefined,
): GradeCue | null {
  if (graded === undefined || graded === announced) return null;
  return graded.correct ? 'correct' : 'wrong';
}
