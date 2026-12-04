/**
 * `gapLength` (`24 §5` P112): how many characters a typed gap's answer has, so the
 * app draws the gap about that wide and the sentence does not re-wrap as the learner
 * types. Only a typed gap gets it: `word_form`, and a `fill_blank` with no chips.
 * The length comes from the database (`answerLengthColumn`), so a read that does not
 * grade still never loads the answer itself.
 */

/** Above this the schema refuses the field; such an answer is not a gap, so none is sent. */
const MAX_GAP_LENGTH = 200;

export function withGapLength<T extends { readonly type: string }>(
  exercise: T,
  answerLength: number | null,
): T {
  if (answerLength === null || answerLength <= 0 || answerLength > MAX_GAP_LENGTH) return exercise;
  const chips = (exercise as { readonly chips?: unknown }).chips;
  const typedGap =
    exercise.type === 'word_form' || (exercise.type === 'fill_blank' && chips === undefined);
  return typedGap ? { ...exercise, gapLength: answerLength } : exercise;
}

/**
 * The same count from a key already in hand (a pack carries its keys): code points,
 * as Postgres `char_length` counts them.
 */
export function answerLengthOf(answerKey: unknown): number | null {
  if (answerKey === null || typeof answerKey !== 'object') return null;
  const correct = (answerKey as { readonly correct?: unknown }).correct;
  return typeof correct === 'string' ? [...correct].length : null;
}
