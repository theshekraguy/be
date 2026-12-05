import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import type { VocabDeckItem, VocabPackWord } from '@boro/schemas';
import {
  EMPTY_TALLY,
  deckEmptyKey,
  deckHasWork,
  deckItemKey,
  deckNextReview,
  deckProgress,
  firstStep,
  newWordCard,
  myWordsPractise,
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
    expect(deckEmptyKey({ newAvailable: 3, newCardsAllowedToday: 0, nextDueAt: null })).toBe(
      'vocab.deck.limitReached',
    );
    expect(
      bn.t(deckEmptyKey({ newAvailable: 3, newCardsAllowedToday: 0, nextDueAt: null })),
    ).not.toBe('');
  });

  it('says there is nothing to study otherwise', () => {
    expect(deckEmptyKey({ newAvailable: 0, newCardsAllowedToday: 0, nextDueAt: null })).toBe(
      'vocab.deck.empty',
    );
    expect(deckEmptyKey({ newAvailable: 0, newCardsAllowedToday: 5, nextDueAt: null })).toBe(
      'vocab.deck.empty',
    );
  });

  it('says the words are already scheduled when a card is waiting (P130)', () => {
    const at = '2026-12-07T05:00:00.000Z';
    expect(deckEmptyKey({ newAvailable: 0, newCardsAllowedToday: 5, nextDueAt: at })).toBe(
      'vocab.deck.scheduled',
    );
    // The spent allowance still wins: new words are what the learner is waiting for.
    expect(deckEmptyKey({ newAvailable: 2, newCardsAllowedToday: 0, nextDueAt: at })).toBe(
      'vocab.deck.limitReached',
    );
    expect(bn.t('vocab.deck.scheduled')).not.toBe('');
  });
});

describe('deckNextReview', () => {
  const now = new Date(2026, 11, 5, 10, 0);

  it('is later today on the device day, a calendar day otherwise', () => {
    expect(deckNextReview(new Date(2026, 11, 5, 23, 40).toISOString(), now)).toEqual({
      kind: 'today',
    });
    expect(deckNextReview(new Date(2026, 11, 7, 1, 5).toISOString(), now)).toEqual({
      kind: 'day',
      day: '2026-12-07',
    });
  });

  it('is null with nothing waiting or an unreadable time', () => {
    expect(deckNextReview(null, now)).toBeNull();
    expect(deckNextReview('not a date', now)).toBeNull();
  });
});

describe('deckHasWork', () => {
  it('is true only with an item this app can play', () => {
    expect(deckHasWork({ items: [] })).toBe(false);
    expect(deckHasWork({ items: [fresh()] })).toBe(true);
    expect(deckHasWork({ items: [review()] })).toBe(true);
  });
});

describe('a new word’s first card (P158)', () => {
  const word = (over: Partial<VocabPackWord> = {}): VocabPackWord => ({
    wordId: UUID_A,
    lemma: 'reluctant',
    pos: ['adj'],
    cefr: 'B2',
    ipaGb: null,
    senseId: UUID_B,
    definitionEn: 'Not wanting to do something.',
    glossBn: 'অনিচ্ছুক',
    glossBn2: 'রাজি নয়',
    example: 'She was reluctant to speak in English.',
    exampleBn: 'সে ইংরেজিতে কথা বলতে অনিচ্ছুক ছিল।',
    mnemonic: { body: 'রি-লাক্ট্যান্ট → রিল্যাক্স করতে চায়।', technique: 'sound_alike' },
    status: 'new',
    ...over,
  });

  it('leads with the Bangla meanings, then the mnemonic and the example in both languages', () => {
    expect(newWordCard(word())).toEqual({
      glosses: ['অনিচ্ছুক', 'রাজি নয়'],
      mnemonic: 'রি-লাক্ট্যান্ট → রিল্যাক্স করতে চায়।',
      example: {
        en: 'She was reluctant to speak in English.',
        bn: 'সে ইংরেজিতে কথা বলতে অনিচ্ছুক ছিল।',
      },
      definition: { text: 'Not wanting to do something.', leads: false },
    });
  });

  it('shows a gloss once, and skips what is not authored', () => {
    const card = newWordCard(
      word({ glossBn2: 'অনিচ্ছুক', mnemonic: null, exampleBn: undefined, example: ' ' }),
    );
    expect(card.glosses).toEqual(['অনিচ্ছুক']);
    expect(card.mnemonic).toBeNull();
    expect(card.example).toBeNull();
    // An older server sends neither the second gloss nor the example's Bangla.
    const older = newWordCard(word({ glossBn2: undefined, exampleBn: undefined }));
    expect(older.glosses).toEqual(['অনিচ্ছুক']);
    expect(older.example).toEqual({ en: 'She was reluctant to speak in English.', bn: null });
  });

  it('lets the English definition lead only when no Bangla gloss is authored', () => {
    const card = newWordCard(word({ glossBn: null, glossBn2: null }));
    expect(card.glosses).toEqual([]);
    expect(card.definition).toEqual({ text: 'Not wanting to do something.', leads: true });
  });
});

// T-046 phone pass, 2026-12-05: a brand-new word in our list, after a lesson had spent
// the day's new-word allowance, gave no Practise and no reason — or "already learning
// these words", which was untrue for the word just added.
describe('myWordsPractise', () => {
  const now = new Date(2026, 11, 5, 10, 0);
  const later = new Date(2026, 11, 5, 18, 0).toISOString();
  const deck = (patch: Partial<Parameters<typeof myWordsPractise>[1] & object>) => ({
    items: [],
    newAvailable: 0,
    newCardsAllowedToday: 5,
    nextDueAt: null,
    ...patch,
  });

  it('offers Practise when the deck can play something, and while it has not answered', () => {
    expect(myWordsPractise(true, deck({ items: [fresh()], newAvailable: 1 }), now)).toEqual({
      kind: 'practise',
    });
    expect(myWordsPractise(true, undefined, now)).toEqual({ kind: 'practise' });
  });

  it('says the new word waits for tomorrow when the allowance is spent, not that it is scheduled', () => {
    expect(
      myWordsPractise(
        true,
        deck({ newAvailable: 1, newCardsAllowedToday: 0, nextDueAt: later }),
        now,
      ),
    ).toEqual({ kind: 'why', key: 'vocab.deck.limitReached', next: null });
  });

  it('says when the next review is when every word is already scheduled (P130)', () => {
    expect(myWordsPractise(true, deck({ nextDueAt: later }), now)).toEqual({
      kind: 'why',
      key: 'vocab.deck.scheduled',
      next: { kind: 'today' },
    });
  });

  it('says there is nothing to practise for words with no item to ask', () => {
    expect(myWordsPractise(true, deck({}), now)).toEqual({
      kind: 'why',
      key: 'myWords.deck.empty',
      next: null,
    });
  });

  it('shows nothing until one of the words is ours', () => {
    expect(myWordsPractise(false, deck({ items: [fresh()] }), now)).toEqual({ kind: 'none' });
  });
});
