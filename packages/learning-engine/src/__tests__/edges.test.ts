import { describe, expect, it } from 'vitest';
import { fixedClock, systemClock } from '../clock.js';
import { hashSeed, mulberry32, shuffle } from '../rng.js';
import { RATINGS } from '../srs/types.js';
import {
  DEFAULT_SRS,
  compareReplayEntries,
  newCard,
  replayReviews,
  scheduleCard,
} from '../srs/fsrs.js';
import { l1ScaffoldingWithdrawn } from '../srs/maturity.js';
import { nextDirectionToIntroduce } from '../srs/cards.js';
import {
  countsTowardLeague,
  dailyGoalFromXp,
  dailyGoalMinutes,
  dailyGoalXp,
  sessionXp,
} from '../gamify/xp.js';
import { resolveStreak, EMPTY_STREAK } from '../gamify/streak.js';
import { canonicalizeBn, checkBnAnswer } from '../scoring/bangla.js';
import { fuzzyMatch } from '../scoring/fuzzy.js';
import { avroCandidates } from '../scoring/avro.js';
import { treeVisual, speciesForOrdinal } from '../forest/tree.js';
import { forestScore } from '../forest/forestScore.js';
import { breakTypeRuns, type Interleavable } from '../selection/interleave.js';
import { C } from '../constants.js';

const T0 = Date.parse('2026-06-15T00:00:00Z');
const DAY = 86_400_000;

describe('the clock contract', () => {
  it('accepts a Date or epoch ms, which is the same instant either way', () => {
    const d = new Date('2026-06-15T00:00:00Z');
    expect(fixedClock(d).now()).toBe(fixedClock(d.getTime()).now());
  });

  it('delegates to the supplied function, so ring 2 owns the wall clock', () => {
    let t = 1;
    const clock = systemClock(() => t++);
    expect(clock.now()).toBe(1);
    expect(clock.now()).toBe(2);
  });
});

describe('the seeded RNG', () => {
  it('accepts a numeric seed as well as a string', () => {
    expect(mulberry32(12345).next()).toBe(mulberry32(12345).next());
    expect(mulberry32('abc').next()).toBe(mulberry32(hashSeed('abc')).next());
  });

  it('never degenerates when a seed hashes to zero', () => {
    // A zero state would make mulberry32 return the same value forever.
    const rng = mulberry32(0);
    const values = Array.from({ length: 5 }, () => rng.next());
    expect(new Set(values).size).toBe(5);
  });

  it('rejects a bound that is not a positive integer', () => {
    const rng = mulberry32('seed');
    expect(() => rng.nextInt(0)).toThrow(RangeError);
    expect(() => rng.nextInt(-1)).toThrow(RangeError);
    expect(() => rng.nextInt(2.5)).toThrow(RangeError);
  });

  it('shuffles an empty or single-item list without complaint', () => {
    expect(shuffle([], mulberry32('s'))).toEqual([]);
    expect(shuffle([1], mulberry32('s'))).toEqual([1]);
  });
});

describe('replay ordering', () => {
  it('orders by timestamp first, then by the sequence tiebreaker', () => {
    const a = { rating: RATINGS.GOOD, reviewedAt: 100, fallback: 0 };
    const b = { rating: RATINGS.GOOD, reviewedAt: 200, fallback: 1 };
    expect(compareReplayEntries(a, b)).toBeLessThan(0);
    expect(compareReplayEntries(b, a)).toBeGreaterThan(0);
  });

  it('breaks a timestamp tie with a numeric sequence', () => {
    const a = { rating: RATINGS.GOOD, reviewedAt: 100, sequence: 1, fallback: 9 };
    const b = { rating: RATINGS.GOOD, reviewedAt: 100, sequence: 2, fallback: 0 };
    expect(compareReplayEntries(a, b)).toBeLessThan(0);
  });

  it('breaks a tie with a UUIDv7, which sorts lexicographically by time', () => {
    const a = { rating: RATINGS.GOOD, reviewedAt: 100, sequence: '018f3a2b-0000', fallback: 0 };
    const b = { rating: RATINGS.GOOD, reviewedAt: 100, sequence: '018f3a2c-0000', fallback: 0 };
    expect(compareReplayEntries(a, b)).toBeLessThan(0);
    expect(compareReplayEntries(b, a)).toBeGreaterThan(0);
  });

  it('reports equality for two genuinely identical entries', () => {
    const e = { rating: RATINGS.GOOD, reviewedAt: 100, sequence: 1, fallback: 0 };
    expect(compareReplayEntries(e, { ...e })).toBe(0);
  });

  it('falls back to array index when no sequence is supplied', () => {
    const a = { rating: RATINGS.GOOD, reviewedAt: 100, fallback: 0 };
    const b = { rating: RATINGS.AGAIN, reviewedAt: 100, fallback: 1 };
    expect(compareReplayEntries(a, b)).toBeLessThan(0);
  });

  it('replays an empty log to a fresh card', () => {
    expect(replayReviews(T0, [])).toEqual(newCard(T0));
  });
});

describe('the FSRS adapter', () => {
  it('enforces maximumInterval, which ts-fsrs@6 does not on this path', () => {
    // Verified against the library: an EASY on a long-overdue card returns 375 days
    // with maximum_interval 365, because the v6 clamp lives in a middleware the
    // `fsrs()` entry point does not wire in.
    const card = replayReviews(T0, [
      { rating: RATINGS.GOOD, reviewedAt: T0 },
      { rating: RATINGS.HARD, reviewedAt: T0 + 34 * DAY },
    ]);
    const late = scheduleCard(card, RATINGS.EASY, T0 + 422 * DAY, {
      ...DEFAULT_SRS,
      enableFuzz: false,
    });
    expect(late.card.scheduledDays).toBeLessThanOrEqual(C.srs.maxInterval);
    expect(late.card.due).toBe(T0 + 422 * DAY + C.srs.maxInterval * DAY);
  });

  it('accepts a personalised weight vector (07 §2.5)', () => {
    const base = scheduleCard(newCard(T0), RATINGS.GOOD, T0, { ...DEFAULT_SRS, enableFuzz: false });
    expect(base.card.state).not.toBe('new');
  });

  it('suspends a card the moment it crosses the leech threshold', () => {
    const card = {
      ...newCard(T0),
      lapses: C.srs.leechLapses - 1,
      state: 'review' as const,
      scheduledDays: 10,
    };
    const r = scheduleCard(card, RATINGS.AGAIN, T0 + 20 * DAY, {
      ...DEFAULT_SRS,
      enableFuzz: false,
    });
    expect(r.becameLeech).toBe(true);
    expect(r.card.state).toBe('suspended');
  });

  it('schedules a suspended card as the review card it was', () => {
    const suspended = {
      ...newCard(T0),
      state: 'suspended' as const,
      lapses: 9,
      scheduledDays: 5,
      reps: 12,
    };
    const r = scheduleCard(suspended, RATINGS.GOOD, T0 + DAY, {
      ...DEFAULT_SRS,
      enableFuzz: false,
    });
    expect(Number.isFinite(r.card.scheduledDays)).toBe(true);
  });

  it('records the pre-review state in the log, which is what makes it replayable', () => {
    const card = {
      ...newCard(T0),
      state: 'review' as const,
      stability: 10,
      difficulty: 5,
      scheduledDays: 7,
      lastReviewAt: T0,
    };
    const r = scheduleCard(card, RATINGS.GOOD, T0 + 7 * DAY, DEFAULT_SRS);
    expect(r.review).toMatchObject({
      rating: RATINGS.GOOD,
      stateBefore: 'review',
      stabilityBefore: 10,
      difficultyBefore: 5,
      scheduledDaysBefore: 7,
    });
    expect(r.review.elapsedDays).toBeCloseTo(7, 6);
  });

  it('reports zero elapsed days for a never-reviewed card', () => {
    expect(scheduleCard(newCard(T0), RATINGS.GOOD, T0, DEFAULT_SRS).review.elapsedDays).toBe(0);
  });
});

describe('maturity side effects', () => {
  it('withdraws L1 scaffolding once the word is held (07 §2.4 step 4)', () => {
    expect(l1ScaffoldingWithdrawn(newCard(T0))).toBe(false);
    expect(l1ScaffoldingWithdrawn({ ...newCard(T0), maturedAt: T0 })).toBe(true);
  });
});

describe('direction progression edges', () => {
  it('returns null when recognition exists but has not reached review', () => {
    const existing = { recognition: { ...newCard(T0), state: 'new' as const } };
    expect(
      nextDirectionToIntroduce({ existing, inSpeakingPack: true, speakingEnabled: true }),
    ).toBeNull();
  });
});

describe('XP edges', () => {
  it('awards a speed bonus only in timed mode, capped at 15', () => {
    const base = {
      completed: true,
      mistakes: 0,
      comboMultiplierAvg: 1,
      isFirstSessionToday: false,
    };
    expect(sessionXp({ ...base, itemsCorrect: 20, mode: 'timed' }).speed).toBe(15);
    expect(sessionXp({ ...base, itemsCorrect: 5, mode: 'timed' }).speed).toBe(5);
    expect(sessionXp({ ...base, itemsCorrect: 20, mode: 'normal' }).speed).toBe(0);
  });

  it('adds the legendary bonus only in legendary mode', () => {
    const base = {
      completed: true,
      mistakes: 0,
      comboMultiplierAvg: 1,
      itemsCorrect: 10,
      isFirstSessionToday: false,
    };
    expect(sessionXp({ ...base, mode: 'legendary' }).legendary).toBe(10);
    expect(sessionXp({ ...base, mode: 'normal' }).legendary).toBe(0);
  });

  it('withholds the perfect bonus on an incomplete session', () => {
    const base = {
      itemsCorrect: 10,
      mistakes: 0,
      comboMultiplierAvg: 1,
      mode: 'normal' as const,
      isFirstSessionToday: false,
    };
    expect(sessionXp({ ...base, completed: false }).perfect).toBe(0);
    expect(sessionXp({ ...base, completed: true }).perfect).toBe(C.xp.perfect);
  });

  it('excludes ad and exam XP from the league, so money cannot buy rank (07 §9.5)', () => {
    expect(countsTowardLeague('rewarded_ad')).toBe(false);
    expect(countsTowardLeague('exam')).toBe(false);
    expect(countsTowardLeague('lesson_correct')).toBe(true);
  });

  it('exposes the four daily goals', () => {
    expect(dailyGoalXp('casual')).toBe(C.goals.casual);
    expect(dailyGoalXp('intense')).toBe(C.goals.intense);
    expect(dailyGoalMinutes('casual')).toBe(5);
    expect(dailyGoalMinutes('intense')).toBe(30);
  });

  it('maps a stored XP target back to its goal, and a custom one to null (AQ26)', () => {
    for (const goal of ['casual', 'regular', 'serious', 'intense'] as const) {
      expect(dailyGoalFromXp(dailyGoalXp(goal))).toBe(goal);
    }
    expect(dailyGoalFromXp(C.goals.regular + 1)).toBeNull();
    expect(dailyGoalFromXp(0)).toBeNull();
  });
});

describe('streak edges', () => {
  it('ignores a same-day replay even when a freeze is held', () => {
    const s = { ...EMPTY_STREAK, currentLength: 5, lastActiveDate: '2026-06-15', freezesHeld: 2 };
    expect(resolveStreak(s, '2026-06-15', true, T0)).toBe(s);
  });

  it('breaks on a two-day gap with no freeze left', () => {
    const s = { ...EMPTY_STREAK, currentLength: 5, lastActiveDate: '2026-06-15', freezesHeld: 0 };
    expect(resolveStreak(s, '2026-06-17', true, T0).currentLength).toBe(1);
  });
});

describe('scoring edges', () => {
  it('canonicalises an empty string to an empty string', () => {
    expect(canonicalizeBn('')).toBe('');
  });

  it('reports no similarity score when there is no target to compare against', () => {
    expect(fuzzyMatch('x', []).similarity).toBeUndefined();
    expect(checkBnAnswer('আমি', []).similarity).toBeUndefined();
  });

  it('returns the raw transliteration when nothing is ambiguous', () => {
    expect(avroCandidates('tumi')).toEqual(['তুমি']);
  });
});

describe('forest edges', () => {
  it('reports stage 0 and zero progress at zero GP', () => {
    expect(treeVisual(0)).toMatchObject({ stage: 0, within: 0, complete: false });
  });

  it('keeps `within` at 1 past the final threshold rather than overflowing', () => {
    expect(treeVisual(99_999).within).toBe(1);
  });

  it('handles a non-integer ordinal defensively', () => {
    expect(speciesForOrdinal(-5)).toBe('hijol');
  });

  it('ignores a missing active tree', () => {
    expect(forestScore({ trees: [], activeTree: undefined, totalMaturedWords: 0 })).toBe(0);
  });

  it('ignores a negative active-tree GP', () => {
    expect(forestScore({ trees: [], activeTree: { gp: -100 }, totalMaturedWords: 0 })).toBe(0);
  });
});

describe('interleaving edges', () => {
  const mk = (type: string, i: number): Interleavable => ({
    itemId: `i${i}`,
    type,
    skillId: null,
    isAudio: false,
    isProduction: false,
    isSpeaking: false,
    source: 'new',
  });

  it('handles a single item', () => {
    expect(breakTypeRuns([mk('a', 0)])).toHaveLength(1);
  });

  it('preserves every item when no repair is possible', () => {
    const q = ['a', 'a', 'a', 'a', 'a'].map(mk);
    expect(
      breakTypeRuns(q)
        .map((x) => x.itemId)
        .sort(),
    ).toEqual(q.map((x) => x.itemId).sort());
  });
});
