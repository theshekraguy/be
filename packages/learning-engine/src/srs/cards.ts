import { C } from '../constants.js';
import type { Card, CardDirection } from './types.js';

/**
 * Card creation and direction progression — `07 §2.3`.
 *
 * A word sense gets up to four cards, introduced PROGRESSIVELY. Introducing all four
 * at once quadruples the daily load and is the classic way Anki-style systems bury
 * beginners, so each direction unlocks only once the one before it reaches `review`.
 */

/** The order directions unlock in. Each needs the previous one at `review`. */
export const DIRECTION_ORDER: readonly CardDirection[] = [
  'recognition',
  'listening',
  'production',
  'speaking',
];

/** `07 §2.3`: which exercise types feed each direction. */
export const DIRECTION_TYPES: Record<CardDirection, readonly string[]> = {
  recognition: ['mcq_text', 'mcq_image', 'match_pairs'],
  listening: ['mcq_audio', 'dictation'],
  production: ['type_translate_en', 'fill_blank'],
  speaking: ['speak_repeat', 'speak_answer'],
};

export interface DirectionAvailability {
  /** Existing cards for this word sense, by direction. */
  readonly existing: Partial<Record<CardDirection, Card>>;
  /** `07 §2.3`: speaking only for words in a speaking pack. */
  readonly inSpeakingPack: boolean;
  /** v0.1 ships no speech scoring at all (`20 §4`), so speaking stays closed. */
  readonly speakingEnabled: boolean;
}

/**
 * Which directions may be introduced now. Returns at most the next one in the order —
 * progressive means one at a time, not "all the ones that qualify".
 */
export function nextDirectionToIntroduce(a: DirectionAvailability): CardDirection | null {
  for (const direction of DIRECTION_ORDER) {
    if (a.existing[direction] !== undefined) continue;

    if (direction === 'recognition') return 'recognition';

    if (direction === 'speaking') {
      if (!a.speakingEnabled || !a.inSpeakingPack) return null;
      // Speaking additionally needs `production` at review, not merely `listening`.
      return reachedReview(a.existing.production) ? 'speaking' : null;
    }

    // `listening` and `production` both unlock off `recognition` reaching review.
    return reachedReview(a.existing.recognition) ? direction : null;
  }
  return null;
}

function reachedReview(card: Card | undefined): boolean {
  if (card === undefined) return false;
  // A suspended card got there by lapsing out of `review`, so it has been there.
  return card.state === 'review' || card.state === 'suspended';
}

/**
 * The new-card throttle — `07 §2.3`.
 *
 * `clamp(round(dailyGoalXp / 5), 5, 25)`: a 10-minute learner gets ~10 new cards a
 * day, not 60. The floor of 5 means even the Casual goal keeps making progress; the
 * ceiling of 25 is what stops an Intense goal becoming tomorrow's 200-card backlog.
 */
export const NEW_CARDS_MIN = 5;
export const NEW_CARDS_MAX = 25;

export function maxNewCardsPerDay(dailyGoalXp: number): number {
  const raw = Math.round(dailyGoalXp / 5);
  return Math.min(NEW_CARDS_MAX, Math.max(NEW_CARDS_MIN, raw));
}

/** How many new cards are still allowed today. */
export function newCardsRemaining(dailyGoalXp: number, introducedToday: number): number {
  return Math.max(0, maxNewCardsPerDay(dailyGoalXp) - introducedToday);
}

/** `07 §2.6`: a leech is suspended after 8 lapses, not flogged indefinitely. */
export function isLeech(card: Card): boolean {
  return card.lapses >= C.srs.leechLapses;
}

/**
 * Re-introducing a suspended leech, on the learner's action only (`07 §2.6`).
 * It restarts from `learning` with the lapse count kept — the history is what told
 * us it was a leech, so erasing it would hide a recurrence.
 */
export function reintroduceLeech(card: Card, at: number): Card {
  return { ...card, state: 'learning', due: at, learningSteps: 0 };
}
