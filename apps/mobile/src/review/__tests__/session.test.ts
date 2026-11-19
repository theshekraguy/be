import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/errors';
import {
  expectedAnswerLabel,
  nextProgress,
  playableCards,
  reviewCopy,
  reviewErrorKey,
  reviewFinished,
} from '../session';

describe('playableCards', () => {
  const cards = [
    { id: 'a', exercise: { type: 'mcq_audio' } },
    { id: 'b', exercise: { type: 'mcq_text' } },
    { id: 'c', exercise: { type: 'speak_repeat' } },
    { id: 'd', exercise: { type: 'tap_build' } },
    { id: 'e', exercise: { type: 'match_pairs' } },
    { id: 'f', exercise: { type: 'fill_blank' } },
    { id: 'g', exercise: { type: 'dictation' } },
    { id: 'h', exercise: { type: 'type_translate_en' } },
    { id: 'i', exercise: { type: 'word_form' } },
    { id: 'j', exercise: { type: 'error_correct' } },
    { id: 'k', exercise: { type: 'mnemonic_recall' } },
  ];

  it('keeps every type the lesson can draw, in order, and drops the rest', () => {
    expect(playableCards(cards).map((card) => card.id)).toEqual([
      'a',
      'b',
      'd',
      'e',
      'f',
      'g',
      'h',
      'i',
      'j',
      'k',
    ]);
  });

  it('does not mutate the queue it was given', () => {
    playableCards(cards);
    expect(cards.map((card) => card.id)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
      'g',
      'h',
      'i',
      'j',
      'k',
    ]);
  });

  it('is finished immediately when nothing is playable', () => {
    const playable = playableCards([{ id: 'a', exercise: { type: 'speak_repeat' } }]);
    expect(playable).toEqual([]);
    expect(reviewFinished(0, playable.length)).toBe(true);
  });
});

describe('review progress', () => {
  it('adds the card XP and steps forward', () => {
    expect(nextProgress({ index: 0, totalXp: 0 }, 2)).toEqual({ index: 1, totalXp: 2 });
    expect(nextProgress({ index: 1, totalXp: 2 }, 0)).toEqual({ index: 2, totalXp: 2 });
  });

  it('is finished only once the index has walked off the playable list', () => {
    expect(reviewFinished(0, 2)).toBe(false);
    expect(reviewFinished(1, 2)).toBe(false);
    expect(reviewFinished(2, 2)).toBe(true);
    expect(reviewFinished(0, 0)).toBe(true);
  });
});

describe('reviewCopy', () => {
  it("renders today's set in Bangla numerals when the locale is bn (07 §2.6)", () => {
    expect(reviewCopy('review.todaysSet', 'bn', { count: 30 })).toBe('আজকের ৩০টা');
  });

  it("renders today's set in Latin digits when the locale is en", () => {
    expect(reviewCopy('review.todaysSet', 'en', { count: 30 })).toBe("Today's 30");
  });

  it("renders the session XP in the locale's digits", () => {
    expect(reviewCopy('review.sessionXp', 'bn', { xp: 12 })).toBe('এই সেশনে ১২ XP');
    expect(reviewCopy('review.sessionXp', 'en', { xp: 12 })).toBe('12 XP this session');
  });
});

describe('expectedAnswerLabel', () => {
  const options = [{ id: 'a', text: 'river' }, { id: 'b', text: 'boat' }, { id: 'c' }];

  it('resolves an option id to its text', () => {
    expect(expectedAnswerLabel('a', options)).toBe('river');
  });

  it('joins several ids and falls back to an id that has no text', () => {
    expect(expectedAnswerLabel(['b', 'c'], options)).toBe('boat, c');
  });

  it('shows a value the card does not know, and nothing when the server omitted it', () => {
    expect(expectedAnswerLabel('elsewhere', options)).toBe('elsewhere');
    expect(expectedAnswerLabel(undefined, options)).toBeNull();
    expect(expectedAnswerLabel([], options)).toBeNull();
  });
});

describe('reviewErrorKey', () => {
  it('maps a request that never arrived to the offline sentence', () => {
    expect(reviewErrorKey(new ApiError('NETWORK', 0))).toBe('error.offline');
    expect(reviewErrorKey(new ApiError('TIMEOUT', 0))).toBe('error.offline');
  });

  it('uses the catalogue key for a learner-facing problem code', () => {
    expect(reviewErrorKey(new ApiError('LESSON_LOCKED', 403))).toBe('error.lessonLocked');
  });

  it('uses the generic sentence when the copy needs a value we do not have, or the error is not an ApiError', () => {
    expect(reviewErrorKey(new ApiError('RATE_LIMITED', 429))).toBe('error.generic');
    expect(reviewErrorKey(new Error('no card'))).toBe('error.generic');
  });
});
