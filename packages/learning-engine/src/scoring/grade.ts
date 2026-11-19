import { exactMatch } from './fuzzy.js';
import type { MatchResult } from './types.js';

/**
 * Server-side grading for the exercise types the app renders — `07 §3.2`, T-027.
 *
 * One dispatcher so a lesson answer, a review grade and an offline replay all score an
 * item the same way (CLAUDE.md §3.2). Types are structural: the engine does not
 * depend on `@boro/schemas`, and ring 2 passes its parsed DTOs straight in.
 */

/** What the app can render AND this function can grade. T-028 extends it. */
export const SERVER_GRADED_TYPES = [
  'mcq_text',
  'mcq_audio',
  'match_pairs',
  'tap_build',
  'fill_blank',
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
  | { readonly kind: string };

export interface GradableKey {
  readonly correct: string | readonly string[];
  readonly alternates?: readonly (string | readonly string[])[];
  readonly pairs?: Readonly<Record<string, string>>;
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
  return productionTypes.includes(item.type) && answer.kind === 'text';
}

/** What to reveal after a miss (`05 §4.4`): the key's primary answer. */
export function expectedOf(key: GradableKey): string | readonly string[] {
  return key.correct;
}

function strings(key: GradableKey): string[] {
  const all = [key.correct, ...(key.alternates ?? [])];
  return all.flatMap((v) => (typeof v === 'string' ? [v] : [...v]));
}

function sameSequence(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
