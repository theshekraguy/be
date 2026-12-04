/**
 * Vocabulary Lab deck study (P114) — the pure part. The screen renders; this
 * decides which items it can show, whether an item starts on its new-word card,
 * how the session tally moves, and which sentence an empty deck becomes.
 */
import type { BnKey } from '@boro/i18n';
import type { VocabDeckItem, VocabDeckResponse } from '@boro/schemas';
import { playableCards } from '../review/session';

export function vocabDeckQueryKey(slug: string): readonly ['vocab', 'deck', string] {
  return ['vocab', 'deck', slug];
}

/** Items this app can draw and the server grades; anything else is skipped, as in review. */
export function playableDeck(items: readonly VocabDeckItem[]): VocabDeckItem[] {
  return playableCards(items);
}

/** Stable per item: a due card by its card id, a new word by its sense. */
export function deckItemKey(item: VocabDeckItem): string {
  return item.kind === 'review' ? `review:${item.card.id}` : `new:${item.word.senseId}`;
}

export type DeckStep = 'intro' | 'exercise';

/** A new word is shown once before it is asked (`07 §2.3` first encounter). A due card is not. */
export function firstStep(item: VocabDeckItem): DeckStep {
  return item.kind === 'new' ? 'intro' : 'exercise';
}

export interface DeckTally {
  readonly index: number;
  readonly totalXp: number;
  readonly answered: number;
  readonly correct: number;
  /** New words met this session: cards the server created (I3). */
  readonly newWords: number;
}

export const EMPTY_TALLY: DeckTally = {
  index: 0,
  totalXp: 0,
  answered: 0,
  correct: 0,
  newWords: 0,
};

/** After Next: fold this answer in and step one playable item forward. */
export function nextTally(
  tally: DeckTally,
  item: VocabDeckItem,
  graded: { readonly correct: boolean; readonly xpAwarded: number },
): DeckTally {
  return {
    index: tally.index + 1,
    totalXp: tally.totalXp + graded.xpAwarded,
    answered: tally.answered + 1,
    correct: tally.correct + (graded.correct ? 1 : 0),
    newWords: tally.newWords + (item.kind === 'new' ? 1 : 0),
  };
}

/** 0–1 through the deck; an answered item counts as done before Next. */
export function deckProgress(index: number, total: number, answered: boolean): number {
  if (total === 0) return 1;
  return Math.min(1, (index + (answered ? 1 : 0)) / total);
}

/**
 * Why there is nothing to study. New words are waiting but today's allowance is
 * spent (`07 §2.3`): say so, so the learner knows it is the day, not the pack.
 * Otherwise the deck's own empty sentence (a pack's, or My Words').
 */
export function deckEmptyKey(
  deck: Pick<VocabDeckResponse, 'newAvailable' | 'newCardsAllowedToday'>,
  empty: BnKey = 'vocab.deck.empty',
): BnKey {
  if (deck.newAvailable > 0 && deck.newCardsAllowedToday === 0) return 'vocab.deck.limitReached';
  return empty;
}
