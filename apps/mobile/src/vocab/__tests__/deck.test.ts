import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import type { VocabDeckItem } from '@boro/schemas';
import {
  EMPTY_TALLY,
  deckEmptyKey,
  deckItemKey,
  deckProgress,
  firstStep,
  nextTally,
  playableDeck,
  vocabDeckQueryKey,
} from '../deck';

const UUID_A = '018f3a2b-7c1e-7a9d-8f4b-2c3d4e5f6a7b';
const UUID_B = '018f3a2b-7c1e-7a9d-8f4b-2c3d4e5f6a7c';

const exercise = (type: string) =>
  ({
    id: UUID_A,
    type,
    skillKey: 'vocabulary',
    prompt: { bn: 'অর্থ বেছে নাও', en: 'Choose the meaning' },
    options: [
      { id: 'a', text: 'one' },
      { id: 'b', text: 'two' },
      { id: 'c', text: 'three' },
    ],
  }) as unknown as VocabDeckItem['exercise'];

const review = (type = 'mcq_text'): VocabDeckItem => ({
  kind: 'review',
  card: {
    id: UUID_A,
    wordSenseId: UUID_B,
    skillId: null,
    direction: 'recognition',
    state: 'review',
    stability: 4,
    difficulty: 5,
    due: '2026-12-01T00:00:00Z',
    lastReviewedAt: null,
    reps: 1,
    lapses: 0,
    scheduledDays: 2,
    maturedAt: null,
    suspended: false,
  },
  exercise: exercise(type),
  itemId: UUID_A,
});

const fresh = (type = 'mcq_text'): VocabDeckItem => ({
  kind: 'new',
  word: {
    wordId: UUID_A,
    lemma: 'bargain',
    pos: ['verb'],
    cefr: 'A2',
    ipaGb: null,
    senseId: UUID_B,
    definitionEn: 'To try to pay less.',
    glossBn: 'দর কষাকষি করা',
    example: null,
    mnemonic: null,
    status: 'new',
  },
  exercise: exercise(type),
  itemId: UUID_A,
});

describe('deck items', () => {
  it('keys a due card by card and a new word by sense', () => {
    expect(deckItemKey(review())).toBe(`review:${UUID_A}`);
    expect(deckItemKey(fresh())).toBe(`new:${UUID_B}`);
    expect(vocabDeckQueryKey('bazaar')).toEqual(['vocab', 'deck', 'bazaar']);
  });

  it('opens a new word on its card and a due card on its exercise', () => {
    expect(firstStep(fresh())).toBe('intro');
    expect(firstStep(review())).toBe('exercise');
  });

  it('skips items this app cannot draw, keeping the order', () => {
    const items = [review('mcq_text'), fresh('mcq_image'), fresh('match_pairs')];
    expect(playableDeck(items).map((i) => i.exercise.type)).toEqual(['mcq_text', 'match_pairs']);
  });
});

describe('the session tally', () => {
  it('folds XP, corrects and words met into the tally and steps forward', () => {
    const one = nextTally(EMPTY_TALLY, fresh(), { correct: true, xpAwarded: 2 });
    const two = nextTally(one, review(), { correct: false, xpAwarded: 0 });
    expect(two).toEqual({ index: 2, totalXp: 2, answered: 2, correct: 1, newWords: 1 });
  });

  it('counts an answered item as done before Next and never passes 1', () => {
    expect(deckProgress(0, 4, false)).toBe(0);
    expect(deckProgress(0, 4, true)).toBe(0.25);
    expect(deckProgress(4, 4, true)).toBe(1);
    expect(deckProgress(0, 0, false)).toBe(1);
  });
});

describe('an empty deck', () => {
  const bn = createTranslator('bn', true);

  it('says the day is spent when new words wait behind the allowance', () => {
    expect(deckEmptyKey({ newAvailable: 3, newCardsAllowedToday: 0 })).toBe(
      'vocab.deck.limitReached',
    );
    expect(bn.t(deckEmptyKey({ newAvailable: 3, newCardsAllowedToday: 0 }))).not.toBe('');
  });

  it('says there is nothing to study otherwise', () => {
    expect(deckEmptyKey({ newAvailable: 0, newCardsAllowedToday: 0 })).toBe('vocab.deck.empty');
    expect(deckEmptyKey({ newAvailable: 0, newCardsAllowedToday: 5 })).toBe('vocab.deck.empty');
  });
});
