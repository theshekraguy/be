import { describe, expect, it } from 'vitest';
import {
  DIRECTION_ORDER,
  DIRECTION_TYPES,
  NEW_CARDS_MAX,
  NEW_CARDS_MIN,
  isLeech,
  maxNewCardsPerDay,
  newCardsRemaining,
  nextDirectionToIntroduce,
  reintroduceLeech,
} from '../cards.js';
import { newCard } from '../fsrs.js';
import { C } from '../../constants.js';
import type { Card } from '../types.js';

const T0 = Date.parse('2026-01-01T00:00:00Z');
const at = (state: Card['state']): Card => ({ ...newCard(T0), state });

describe('progressive direction introduction — 07 §2.3', () => {
  it('starts with recognition and nothing else', () => {
    expect(
      nextDirectionToIntroduce({ existing: {}, inSpeakingPack: true, speakingEnabled: true }),
    ).toBe('recognition');
  });

  it('waits for recognition to reach review before unlocking listening', () => {
    // Introducing all four at once quadruples the daily load — the classic way
    // Anki-style systems bury beginners.
    expect(
      nextDirectionToIntroduce({
        existing: { recognition: at('learning') },
        inSpeakingPack: false,
        speakingEnabled: false,
      }),
    ).toBeNull();
    expect(
      nextDirectionToIntroduce({
        existing: { recognition: at('review') },
        inSpeakingPack: false,
        speakingEnabled: false,
      }),
    ).toBe('listening');
  });

  it('unlocks one direction at a time, in order', () => {
    const existing = { recognition: at('review'), listening: at('review') };
    expect(
      nextDirectionToIntroduce({ existing, inSpeakingPack: false, speakingEnabled: false }),
    ).toBe('production');
  });

  it('gates speaking on production reaching review AND a speaking pack', () => {
    const existing = {
      recognition: at('review'),
      listening: at('review'),
      production: at('learning'),
    };
    expect(
      nextDirectionToIntroduce({ existing, inSpeakingPack: true, speakingEnabled: true }),
    ).toBeNull();

    const ready = { ...existing, production: at('review') };
    expect(
      nextDirectionToIntroduce({ existing: ready, inSpeakingPack: true, speakingEnabled: true }),
    ).toBe('speaking');
    expect(
      nextDirectionToIntroduce({ existing: ready, inSpeakingPack: false, speakingEnabled: true }),
    ).toBeNull();
  });

  it('keeps speaking closed in v0.1, which ships no speech scoring (20 §4)', () => {
    const ready = { recognition: at('review'), listening: at('review'), production: at('review') };
    expect(
      nextDirectionToIntroduce({ existing: ready, inSpeakingPack: true, speakingEnabled: false }),
    ).toBeNull();
  });

  it('returns null once every direction exists', () => {
    const all = {
      recognition: at('review'),
      listening: at('review'),
      production: at('review'),
      speaking: at('review'),
    };
    expect(
      nextDirectionToIntroduce({ existing: all, inSpeakingPack: true, speakingEnabled: true }),
    ).toBeNull();
  });

  it('counts a suspended card as having reached review', () => {
    // A leech got suspended by lapsing OUT of review, so it has been there.
    expect(
      nextDirectionToIntroduce({
        existing: { recognition: at('suspended') },
        inSpeakingPack: false,
        speakingEnabled: false,
      }),
    ).toBe('listening');
  });

  it('names exercise types for every direction', () => {
    for (const d of DIRECTION_ORDER) expect(DIRECTION_TYPES[d].length).toBeGreaterThan(0);
  });
});

describe('the new-card throttle — 07 §2.3', () => {
  it('gives a 10-minute learner about ten new cards, not sixty', () => {
    expect(maxNewCardsPerDay(C.goals.regular)).toBe(10);
  });

  it('floors at 5 so even the Casual goal makes progress', () => {
    expect(maxNewCardsPerDay(C.goals.casual)).toBe(NEW_CARDS_MIN);
    expect(maxNewCardsPerDay(1)).toBe(NEW_CARDS_MIN);
  });

  it('caps at 25 so an Intense goal is not tomorrow’s 200-card backlog', () => {
    expect(maxNewCardsPerDay(C.goals.intense)).toBe(NEW_CARDS_MAX);
    expect(maxNewCardsPerDay(100_000)).toBe(NEW_CARDS_MAX);
  });

  it('never reports negative headroom', () => {
    expect(newCardsRemaining(C.goals.regular, 999)).toBe(0);
    expect(newCardsRemaining(C.goals.regular, 0)).toBe(10);
  });
});

describe('leeches — 07 §2.6', () => {
  it('flags a card at the lapse threshold, not before', () => {
    expect(isLeech({ ...newCard(T0), lapses: C.srs.leechLapses - 1 })).toBe(false);
    expect(isLeech({ ...newCard(T0), lapses: C.srs.leechLapses })).toBe(true);
  });

  it('re-introduces from learning but keeps the lapse history', () => {
    // Erasing the history would hide a recurrence; the history is what told us it
    // was a leech in the first place.
    const leech = { ...newCard(T0), state: 'suspended' as const, lapses: 9 };
    const back = reintroduceLeech(leech, T0 + 1000);
    expect(back.state).toBe('learning');
    expect(back.lapses).toBe(9);
    expect(back.learningSteps).toBe(0);
    expect(back.due).toBe(T0 + 1000);
  });
});
