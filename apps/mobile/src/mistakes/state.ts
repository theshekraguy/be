/**
 * The pure part of the Mistake Ledger. The screens render; this decides the
 * progress line, which retry item is on screen, and what a grade counts as.
 *
 * An item leaves after `MISTAKE_LEDGER.resolveAfterCorrects` counted corrects,
 * each on a later local day (P58). This file does not count days — the server
 * does, and sends `consecutiveCorrects`.
 */
import { MISTAKE_LEDGER } from '@boro/learning-engine';
import type { BnKey, Translator } from '@boro/i18n';
import { learnerCopy } from '../copy';
import { ApiError } from '../api/errors';
import { isServerGraded } from '../exercise/types';
import { feedbackKey } from '../lesson/results';

/** Open-mistake pages. Exact: it must not be a prefix of the retry quiz key. */
export const MISTAKES_LIST_KEY = ['mistakes', 'list'] as const;

/** One retry set per visit. A different key from the ledger pages. */
export const MISTAKES_RETRY_KEY = ['mistakes', 'retry'] as const;

function nonNegative(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.trunc(value);
}

/**
 * `{{done}} / {{total}} days`. The total is the engine constant, never a
 * literal 2. Numerals follow the translator (AQ26, P48).
 */
export function mistakeProgressLabel(consecutiveCorrects: number, copy: Translator): string {
  return learnerCopy(copy, 'mistakes.progress', {
    done: nonNegative(consecutiveCorrects),
    total: MISTAKE_LEDGER.resolveAfterCorrects,
  });
}

/**
 * The "সঠিক:" line. A match_pairs miss stored before the pairs were written
 * (P50) arrives as `''`, and a label with nothing after it is omitted (P69).
 * A newer row carries the pairs text, so the line shows.
 */
export function mistakeExpectedLine(expectedAnswer: string, copy: Translator): string | null {
  if (expectedAnswer.length === 0) return null;
  return learnerCopy(copy, 'mistakes.correctAnswer', { answer: expectedAnswer });
}

/**
 * The exercise prompt in the learner's UI language. `null` when the API sent
 * none — the card then looks as it did before the prompt field existed.
 */
export function mistakePromptText(
  prompt: { readonly bn: string; readonly en: string } | null,
  locale: 'bn' | 'en',
): string | null {
  if (prompt === null) return null;
  return prompt[locale];
}

/** The empty ledger. The count is the same constant the progress line uses. */
export function mistakeEmptyCopy(copy: Translator): string {
  return learnerCopy(copy, 'mistakes.empty', { count: MISTAKE_LEDGER.resolveAfterCorrects });
}

/** The practise button is only offered when there is a row to practise. */
export function canPractise(rowCount: number): boolean {
  return rowCount > 0;
}

/** Pages in fetch order. The server already ordered each page newest first. */
export function ledgerRows<T>(pages: readonly { readonly data: readonly T[] }[]): T[] {
  return pages.flatMap((page) => page.data);
}

/**
 * Items this quiz can draw: whatever `isServerGraded` names. The retry endpoint
 * serves the same list. Anything else would sit on screen with Check disabled.
 */
export function playableRetries<T extends { readonly exercise: { readonly type: string } }>(
  items: readonly T[],
): T[] {
  return items.filter((item) => isServerGraded(item.exercise.type));
}

export interface RetryWalk {
  readonly index: number;
  readonly answered: number;
  readonly correct: number;
  readonly cleared: number;
}

export function startRetry(): RetryWalk {
  return { index: 0, answered: 0, correct: 0, cleared: 0 };
}

/** True once the walk has stepped off the end, including an empty set. */
export function retryFinished(index: number, itemCount: number): boolean {
  return index >= itemCount;
}

export interface GradedMistake {
  readonly correct: boolean;
  readonly resolved: boolean;
}

/**
 * A graded answer counts. A row that was already cleared elsewhere (`skipped`)
 * does not: the learner did not answer it in this quiz, and it must not add a
 * correct or a clear.
 */
export function advanceRetry(walk: RetryWalk, outcome: GradedMistake | 'skipped'): RetryWalk {
  if (outcome === 'skipped') {
    return {
      index: walk.index + 1,
      answered: walk.answered,
      correct: walk.correct,
      cleared: walk.cleared,
    };
  }
  return {
    index: walk.index + 1,
    answered: walk.answered + 1,
    correct: walk.correct + (outcome.correct ? 1 : 0),
    cleared: walk.cleared + (outcome.resolved ? 1 : 0),
  };
}

export interface RetrySummary {
  readonly answered: number;
  readonly correct: number;
  readonly cleared: number;
}

/** The three figures the summary shows. A bad count renders as zero, not NaN. */
export function retrySummary(walk: RetryWalk): RetrySummary {
  return {
    answered: nonNegative(walk.answered),
    correct: nonNegative(walk.correct),
    cleared: nonNegative(walk.cleared),
  };
}

export interface MistakeFeedback {
  readonly titleKey: BnKey;
  /** Set when the grade says something about the ledger itself. A miss has none. */
  readonly lineKey: BnKey | null;
}

/**
 * The title is the lesson's (a typo is still correct). The line is the ledger's:
 * cleared, or correct but waiting on another day (P58). A miss only reveals the
 * expected answer, which the screen already knows how to show.
 */
export function mistakeFeedback(
  correct: boolean,
  matchKind: string,
  resolved: boolean,
): MistakeFeedback {
  if (resolved) return { titleKey: feedbackKey(correct, matchKind), lineKey: 'mistakes.cleared' };
  if (correct) {
    return { titleKey: feedbackKey(correct, matchKind), lineKey: 'mistakes.anotherDay' };
  }
  return { titleKey: feedbackKey(correct, matchKind), lineKey: null };
}

/**
 * The row was resolved between the list and this answer. The quiz skips it;
 * the learner does not see an error for a row that is already gone.
 */
export function clearedElsewhere(err: unknown): boolean {
  return err instanceof ApiError && err.code === 'MISTAKE_NOT_FOUND';
}
