/**
 * Vocabulary Lab deck study (P114) — the pure part. The screen renders; this
 * decides which items it can show, whether an item starts on its new-word card,
 * how the session tally moves, and which sentence an empty deck becomes.
 */
import type { BnKey } from '@boro/i18n';
import type { VocabDeckItem, VocabDeckResponse, VocabPackWord } from '@boro/schemas';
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
  deck: Pick<VocabDeckResponse, 'newAvailable' | 'newCardsAllowedToday' | 'nextDueAt'>,
  empty: BnKey = 'vocab.deck.empty',
): BnKey {
  if (deck.newAvailable > 0 && deck.newCardsAllowedToday === 0) return 'vocab.deck.limitReached';
  // Every word is already on the learner's schedule: say that, not "add words" (P130).
  if (deck.newAvailable === 0 && deck.nextDueAt !== null) return 'vocab.deck.scheduled';
  return empty;
}

/** When an empty deck's next card comes back: later today, or a calendar day. */
export type DeckNextReview =
  { readonly kind: 'today' } | { readonly kind: 'day'; readonly day: string };

/**
 * `nextDueAt` as the learner reads it (P130): "later today" on the device's own day,
 * otherwise that day as `YYYY-MM-DD` in the device's zone. Display only — nothing
 * is computed from it, so the device's current zone is the right one here.
 */
export function deckNextReview(nextDueAt: string | null, now: Date): DeckNextReview | null {
  if (nextDueAt === null) return null;
  const at = new Date(nextDueAt);
  if (Number.isNaN(at.getTime())) return null;
  const day = deviceDay(at);
  return day === deviceDay(now) ? { kind: 'today' } : { kind: 'day', day };
}

function deviceDay(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Something in the deck this app can play now: what the Practise button waits for. */
export function deckHasWork(deck: Pick<VocabDeckResponse, 'items'>): boolean {
  return playableDeck(deck.items).length > 0;
}

/**
 * What a new word's first card shows, in order (founder's phone pass, 2026-12-05,
 * P158). `02 §6.4`: a `new` word's Bangla gloss is shown "always, prominently", so the
 * card leads with its Bangla meanings, then its authored mnemonic (never generated,
 * D12), then the example with its Bangla. The English definition comes last and
 * small — unless no Bangla gloss is authored, when it is the only meaning there is
 * and leads.
 */
export interface NewWordCardModel {
  /** The Bangla glosses, first then second, each shown once. */
  readonly glosses: readonly string[];
  readonly mnemonic: string | null;
  readonly example: { readonly en: string; readonly bn: string | null } | null;
  readonly definition: { readonly text: string; readonly leads: boolean };
}

function present(text: string | null | undefined): string | null {
  if (text === null || text === undefined) return null;
  return text.trim().length > 0 ? text : null;
}

export function newWordCard(word: VocabPackWord): NewWordCardModel {
  const glosses: string[] = [];
  for (const gloss of [present(word.glossBn), present(word.glossBn2)]) {
    if (gloss !== null && !glosses.includes(gloss)) glosses.push(gloss);
  }
  const example = present(word.example);
  return {
    glosses,
    mnemonic: present(word.mnemonic?.body),
    example: example === null ? null : { en: example, bn: present(word.exampleBn) },
    definition: { text: word.definitionEn, leads: glosses.length === 0 },
  };
}

/** What the My Words list shows where Practise goes. */
export type PractiseView =
  | { readonly kind: 'practise' }
  | { readonly kind: 'none' }
  /** No Practise, and why: the same sentence the deck itself would say (P146). */
  | { readonly kind: 'why'; readonly key: BnKey; readonly next: DeckNextReview | null };

/**
 * Practise, or the reason there is none (P130, P146). Practise needs a playable item
 * (P130); until the deck answers, or if it fails, Practise stays, so a slow network
 * hides nothing. Without one, the list says what the deck would say, in the deck's
 * order (`deckEmptyKey`): today's new-word allowance is spent (a new word is waiting
 * for tomorrow, `07 §2.3`), or every word is already scheduled, or nothing can be
 * practised. Before P146 the list checked only "scheduled", so a learner whose
 * allowance a lesson had spent saw no Practise and no reason (founder, 2026-12-05).
 */
export function myWordsPractise(
  studyable: boolean,
  deck:
    | Pick<VocabDeckResponse, 'items' | 'newAvailable' | 'newCardsAllowedToday' | 'nextDueAt'>
    | undefined,
  now: Date,
): PractiseView {
  if (!studyable) return { kind: 'none' };
  if (deck === undefined || deckHasWork(deck)) return { kind: 'practise' };
  const key = deckEmptyKey(deck, 'myWords.deck.empty');
  return {
    kind: 'why',
    key,
    next: key === 'vocab.deck.scheduled' ? deckNextReview(deck.nextDueAt, now) : null,
  };
}
