/**
 * The pure part of the review screen. The screen renders; this decides which card
 * is shown, what the header counts, and which sentence a failed call becomes.
 */
import {
  problemCodeKey,
  translate,
  type BnKey,
  type InterpolationValues,
  type Locale,
} from '@boro/i18n';
import { expectedLabel } from '../exercise/answer';
import { isServerGraded } from '../exercise/types';
import { ApiError } from '../api/errors';

export interface ReviewExerciseRef {
  readonly exercise: { readonly type: string };
}

/**
 * Cards this screen can draw: whatever `isServerGraded` names. Anything else is
 * skipped — not graded, and not surfaced as an error. T-028 added the five typed
 * types to that list; this screen still filters with it and draws `ExerciseBody`.
 */
export function playableCards<T extends ReviewExerciseRef>(cards: readonly T[]): T[] {
  return cards.filter((card) => isServerGraded(card.exercise.type));
}

export interface ReviewProgress {
  readonly index: number;
  readonly totalXp: number;
}

/** After Next: fold this card's XP into the session and step one playable card forward. */
export function nextProgress(progress: ReviewProgress, xpAwarded: number): ReviewProgress {
  return { index: progress.index + 1, totalXp: progress.totalXp + xpAwarded };
}

/** True when the playable list is empty or the learner has stepped past its end. */
export function reviewFinished(index: number, playableCount: number): boolean {
  return index >= playableCount;
}

/**
 * Counts and XP on this screen. Bangla numerals follow the locale itself.
 *
 * `04 §4.3` makes Bangla numerals a setting that defaults off, and that setting
 * has no screen yet. The brief asks for Bangla digits whenever the locale is `bn`,
 * so this passes `banglaNumerals` from the locale rather than from the setting.
 */
export function reviewCopy(key: BnKey, locale: Locale, values: InterpolationValues = {}): string {
  return translate(key, values, { locale, banglaNumerals: locale === 'bn' });
}

export interface AnswerOption {
  readonly id: string;
  readonly text?: string;
}

/**
 * What to show under a miss. The server sends the answer key (`expected`), which
 * for `mcq_text` is an option id. The learner should see the option's text; an id
 * that is not on the card is shown as the server sent it.
 */
export function expectedAnswerLabel(
  expected: string | readonly string[] | undefined,
  options: readonly AnswerOption[],
): string | null {
  return expectedLabel({ type: 'mcq_text', options }, expected);
}

/**
 * A failed call, as a catalogue key. `NETWORK` and `TIMEOUT` are the client's own
 * codes (the request never got an answer); they are not in `problemCodeKey`'s enum.
 *
 * `error.rateLimited` needs a seconds count, and `ApiError` does not carry one.
 * TODO(spec): surface Retry-After. Until then the generic retry sentence, which
 * still says what to do next (`01 §9`).
 */
export function reviewErrorKey(err: unknown): BnKey {
  if (!(err instanceof ApiError)) return 'error.generic';
  if (err.code === 'NETWORK' || err.code === 'TIMEOUT') return 'error.offline';
  const key = problemCodeKey(err.code);
  if (key === 'error.rateLimited') return 'error.generic';
  return key;
}
