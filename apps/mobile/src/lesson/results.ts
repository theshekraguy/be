/**
 * What the results screen says, and where its one button goes.
 * Pure: the screen renders the strings and the route.
 */
import type { BnKey } from '@boro/i18n';
import type { HeartsState } from '@boro/schemas';

export interface Suggestion {
  readonly kind: 'lesson' | 'review' | 'mistake_ledger' | 'rest';
  readonly lessonId: string | null;
}

export interface NextStep {
  readonly href: string;
  readonly labelKey: BnKey;
}

/**
 * `review` opens the review queue. `mistake_ledger` opens the ledger (T-045c).
 * `lesson` opens that lesson, or home when the server sent no id. `rest` goes home.
 */
export function nextStep(suggestion: Suggestion): NextStep {
  if (suggestion.kind === 'review') return { href: '/review', labelKey: 'nav.review' };
  if (suggestion.kind === 'mistake_ledger') {
    return { href: '/mistakes', labelKey: 'mistakes.entry' };
  }
  if (suggestion.kind === 'lesson' && suggestion.lessonId !== null) {
    return { href: `/lesson/${suggestion.lessonId}`, labelKey: 'lesson.continue' };
  }
  return { href: '/', labelKey: 'lesson.goHome' };
}

/** Stage copy is shown only when the tree actually moved. A null tree has no stage. */
export function stageChanged(
  tree: { readonly stageBefore: number; readonly stageAfter: number } | null,
): boolean {
  return tree !== null && tree.stageBefore !== tree.stageAfter;
}

/**
 * `HeartRow` takes a number, `'unlimited'`, or null (the row hides).
 * `HeartsState` uses `enabled: false` for "hearts are off" and `hearts: null`
 * for unlimited (`02 §5.4`).
 */
export function heartRowCount(hearts: HeartsState | null): number | 'unlimited' | null {
  if (hearts === null || !hearts.enabled) return null;
  if (hearts.hearts === null) return 'unlimited';
  return hearts.hearts;
}

/** A typo is correct (`07 §3.3`). The title must not read as a miss. */
export function feedbackKey(correct: boolean, matchKind: string): BnKey {
  if (!correct) return 'lesson.wrong';
  if (matchKind === 'typo') return 'lesson.almost';
  if (matchKind === 'spelling') return 'lesson.spellingNote';
  return 'lesson.correct';
}
