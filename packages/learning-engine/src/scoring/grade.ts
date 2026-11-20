import { C } from '../constants.js';
import { exactMatch, fuzzyMatch } from './fuzzy.js';
import type { MatchResult } from './types.js';

/**
 * Server-side grading for the exercise types the app renders — `07 §3.2`, T-027.
 *
 * One dispatcher so a lesson answer, a review grade and an offline replay all score an
 * item the same way (CLAUDE.md §3.2). Types are structural: the engine does not
 * depend on `@boro/schemas`, and ring 2 passes its parsed DTOs straight in.
 */

/**
 * Every type this function grades: the ten v0.1 types (`20 §6.1`) minus the
 * speaking/writing ones v0.1 does not author. Which of these a CLIENT can render is a
 * separate list in ring 2 — grading a type is not the same as serving it.
 */
export const SERVER_GRADED_TYPES = [
  'mcq_text',
  'mcq_audio',
  'match_pairs',
  'tap_build',
  'fill_blank',
  'type_translate_en',
  'dictation',
  'word_form',
  'error_correct',
  'mnemonic_recall',
] as const;
export type ServerGradedType = (typeof SERVER_GRADED_TYPES)[number];

export function isServerGraded(type: string): type is ServerGradedType {
  return (SERVER_GRADED_TYPES as readonly string[]).includes(type);
}

export type GradableAnswer =
  | { readonly kind: 'option'; readonly optionId: string }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'sequence'; readonly tokenIds: readonly string[] }
  | { readonly kind: 'pairs'; readonly pairs: Readonly<Record<string, string>> }
  | { readonly kind: 'span_and_text'; readonly span: Span; readonly text: string }
  | { readonly kind: string };

/** A half-open character range `[start, end)` in the exercise's sentence. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

export interface GradableKey {
  readonly correct: string | readonly string[];
  readonly alternates?: readonly (string | readonly string[])[];
  readonly pairs?: Readonly<Record<string, string>>;
  /** `error_correct`: where the mistake is. */
  readonly span?: Span;
}

export interface GradableItem {
  readonly type: string;
  /** `fill_blank` tapped instead of typed: the server resolves a chip id to its text. */
  readonly chips?: readonly { readonly id: string; readonly text: string }[];
}

const WRONG: MatchResult = { ok: false, kind: 'wrong' };
const EXACT: MatchResult = { ok: true, kind: 'exact' };

/**
 * Grades one answer, or returns null for a type this server does not grade yet — an
 * honest refusal rather than a guess. A malformed answer (wrong `kind` for the type)
 * is simply wrong, never an error: an old client must not 500 the lesson.
 */
export function gradeAnswer(
  item: GradableItem,
  answer: GradableAnswer,
  key: GradableKey,
): MatchResult | null {
  switch (item.type) {
    case 'mcq_text':
    case 'mcq_audio': {
      // `07 §3.2`: exact id match against `correct` ∪ `alternates`.
      if (answer.kind !== 'option' || !('optionId' in answer)) return WRONG;
      return strings(key).includes(answer.optionId) ? EXACT : WRONG;
    }
    case 'match_pairs': {
      // Every pair, and only those pairs: a partial grid is not a correct answer.
      if (answer.kind !== 'pairs' || !('pairs' in answer) || key.pairs === undefined) return WRONG;
      const want = Object.entries(key.pairs);
      const got = answer.pairs;
      if (Object.keys(got).length !== want.length) return WRONG;
      return want.every(([left, right]) => got[left] === right) ? EXACT : WRONG;
    }
    case 'tap_build': {
      // Exact token sequence; `alternates` may list up to 3 other valid orders.
      if (answer.kind !== 'sequence' || !('tokenIds' in answer)) return WRONG;
      const orders = [key.correct, ...(key.alternates ?? [])].filter((o): o is readonly string[] =>
        Array.isArray(o),
      );
      return orders.some((o) => sameSequence(o, answer.tokenIds)) ? EXACT : WRONG;
    }
    case 'fill_blank': {
      // Normalised exact against `correct` ∪ `alternates`. A chip answers with its text.
      let text: string | undefined;
      if (answer.kind === 'text' && 'text' in answer) text = answer.text;
      else if (answer.kind === 'option' && 'optionId' in answer) {
        const optionId = answer.optionId;
        text = item.chips?.find((c) => c.id === optionId)?.text;
      }
      if (text === undefined) return WRONG;
      return exactMatch(text, strings(key));
    }
    case 'word_form': {
      // Normalised exact: the FORM is the skill, so "goed" for "went" is not a typo.
      if (answer.kind !== 'text' || !('text' in answer)) return WRONG;
      return exactMatch(answer.text, strings(key));
    }
    case 'type_translate_en':
    case 'dictation':
    case 'mnemonic_recall': {
      // Fuzzy (`07 §3.3`): a typo is correct, maps to HARD and costs no heart.
      // `normalizeEn` already drops terminal punctuation, which is what makes
      // dictation "punctuation-lenient" (`02 §5.2`).
      if (answer.kind !== 'text' || !('text' in answer)) return WRONG;
      return fuzzyMatch(answer.text, strings(key));
    }
    case 'error_correct': {
      // Find the mistake AND fix it (`07 §3.2`): the tapped span must overlap the
      // key's, and the typed replacement must fuzzy-match the correction.
      if (answer.kind !== 'span_and_text' || !('span' in answer) || key.span === undefined) {
        return WRONG;
      }
      if (spanOverlap(answer.span, key.span) < C.scoring.errorSpanMinOverlap) return WRONG;
      const fixed = fuzzyMatch(answer.text, strings(key));
      return fixed.ok ? fixed : WRONG;
    }
    default:
      return null;
  }
}

/**
 * Whether this answer is evidence of PRODUCTION (`07 §2.2`: only production may earn
 * `EASY`). A `fill_blank` answered by tapping a chip is recognition, not production.
 */
export function isProductionAnswer(
  item: GradableItem,
  answer: GradableAnswer,
  productionTypes: readonly string[],
): boolean {
  return (
    productionTypes.includes(item.type) &&
    (answer.kind === 'text' || answer.kind === 'span_and_text')
  );
}

/**
 * Intersection over union of two half-open spans, 0..1 (GQ24). An empty or inverted
 * span overlaps nothing.
 */
export function spanOverlap(a: Span, b: Span): number {
  const lenA = Math.max(0, a.end - a.start);
  const lenB = Math.max(0, b.end - b.start);
  if (lenA === 0 || lenB === 0) return 0;
  const inter = Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
  return inter / (lenA + lenB - inter);
}

/** What to reveal after a miss (`05 §4.4`): the key's primary answer.
 *  `match_pairs` keeps that empty (`correct: []`, P50). Its pairs are `expectedPairsOf`. */
export function expectedOf(key: GradableKey): string | readonly string[] {
  return key.correct;
}

/**
 * The correct left→right map when the key carries `pairs`, otherwise undefined
 * (P71). The answer response sends this only after a wrong answer.
 */
export function expectedPairsOf(key: GradableKey): Readonly<Record<string, string>> | undefined {
  return key.pairs;
}

function strings(key: GradableKey): string[] {
  const all = [key.correct, ...(key.alternates ?? [])];
  return all.flatMap((v) => (typeof v === 'string' ? [v] : [...v]));
}

function sameSequence(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
