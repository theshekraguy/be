import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { C } from '../../constants.js';
import { newCard } from '../../srs/fsrs.js';
import type { DueCard } from '../../srs/load.js';
import type { Card } from '../../srs/types.js';
import { nextDeckReviewAt, planVocabDeck } from '../vocabDeck.js';

const T0 = Date.parse('2026-06-15T12:00:00Z');
const DAY = 86_400_000;
const LIMIT = C.srs.maxReviewsPerSession;

interface Due extends DueCard {
  readonly id: string;
}

const card = (over: Partial<Card> = {}): Card => ({ ...newCard(T0), state: 'review', ...over });

const dueCards = (n: number): Due[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `due-${i}`,
    card: card({ due: T0 - (i + 1) * DAY, scheduledDays: 10 }),
    skillKey: `unit:${i % 4}`,
  }));

const words = (n: number): string[] => Array.from({ length: n }, (_, i) => `word-${i}`);

describe('planVocabDeck — P114', () => {
  it('serves due cards first, then new words in pack order up to the throttle', () => {
    const deck = planVocabDeck({
      due: dueCards(3),
      newWords: words(10),
      newAllowedToday: 4,
      now: T0,
    });
    expect(deck.due).toHaveLength(3);
    expect(deck.newWords).toEqual(['word-0', 'word-1', 'word-2', 'word-3']);
    expect(deck.dueTotal).toBe(3);
  });

  it('introduces nothing when the day’s new-card allowance is spent', () => {
    const deck = planVocabDeck({ due: [], newWords: words(5), newAllowedToday: 0, now: T0 });
    expect(deck.newWords).toEqual([]);
  });

  it('leaves no room for new words when the backlog fills the session', () => {
    const deck = planVocabDeck({
      due: dueCards(LIMIT + 5),
      newWords: words(5),
      newAllowedToday: 10,
      now: T0,
    });
    expect(deck.due).toHaveLength(LIMIT);
    expect(deck.newWords).toEqual([]);
    expect(deck.dueTotal).toBe(LIMIT + 5);
  });

  it('keeps cards that are not yet due out of the deck', () => {
    const later: Due = { id: 'later', card: card({ due: T0 + DAY }), skillKey: 'unit:x' };
    const deck = planVocabDeck({ due: [later], newWords: [], newAllowedToday: 5, now: T0 });
    expect(deck.due).toEqual([]);
    expect(deck.dueTotal).toBe(0);
  });

  it('returns the caller’s own objects for due cards', () => {
    const due = dueCards(2);
    const deck = planVocabDeck({ due, newWords: [], newAllowedToday: 5, now: T0 });
    for (const d of deck.due) expect(due).toContain(d);
  });
});

describe('planVocabDeck properties', () => {
  const input = fc.record({
    dueCount: fc.integer({ min: 0, max: LIMIT * 2 }),
    newCount: fc.integer({ min: 0, max: 60 }),
    newAllowedToday: fc.integer({ min: -3, max: 30 }),
  });

  it('never exceeds the session cap, the throttle or the words available', () => {
    fc.assert(
      fc.property(input, ({ dueCount, newCount, newAllowedToday }) => {
        const deck = planVocabDeck({
          due: dueCards(dueCount),
          newWords: words(newCount),
          newAllowedToday,
          now: T0,
        });
        expect(deck.due.length + deck.newWords.length).toBeLessThanOrEqual(LIMIT);
        expect(deck.newWords.length).toBeLessThanOrEqual(Math.max(0, newAllowedToday));
        expect(deck.newWords.length).toBeLessThanOrEqual(newCount);
        expect(deck.dueTotal).toBe(dueCount);
      }),
    );
  });

  it('new words are always a prefix of the pack order', () => {
    fc.assert(
      fc.property(input, ({ dueCount, newCount, newAllowedToday }) => {
        const all = words(newCount);
        const deck = planVocabDeck({
          due: dueCards(dueCount),
          newWords: all,
          newAllowedToday,
          now: T0,
        });
        expect(deck.newWords).toEqual(all.slice(0, deck.newWords.length));
      }),
    );
  });

  it('due cards are served before any new word is offered', () => {
    fc.assert(
      fc.property(input, ({ dueCount, newCount, newAllowedToday }) => {
        const deck = planVocabDeck({
          due: dueCards(dueCount),
          newWords: words(newCount),
          newAllowedToday,
          now: T0,
        });
        if (deck.newWords.length > 0) {
          expect(deck.due).toHaveLength(Math.min(dueCount, LIMIT));
        }
      }),
    );
  });
});

describe('nextDeckReviewAt', () => {
  it('is the earliest due time still in the future', () => {
    expect(nextDeckReviewAt([T0 + 3 * DAY, T0 - DAY, T0 + DAY, T0], T0)).toBe(T0 + DAY);
  });

  it('is null with no card waiting', () => {
    expect(nextDeckReviewAt([], T0)).toBeNull();
    expect(nextDeckReviewAt([T0 - DAY, T0], T0)).toBeNull();
    expect(nextDeckReviewAt([Number.NaN], T0)).toBeNull();
  });

  it('is after now and no later than any future due time', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -30, max: 30 })), (offsets) => {
        const dueAts = offsets.map((d) => T0 + d * DAY);
        const next = nextDeckReviewAt(dueAts, T0);
        const future = dueAts.filter((at) => at > T0);
        if (future.length === 0) return next === null;
        return next !== null && next > T0 && future.every((at) => next <= at);
      }),
    );
  });
});
