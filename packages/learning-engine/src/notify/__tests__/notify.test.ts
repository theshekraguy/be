import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { C } from '../../constants.js';
import { addDays } from '../../timing/localDay.js';
import {
  DEFAULT_PUSH_PREFS,
  NOTIFY_CATEGORIES,
  categoryCap,
  gatePush,
  isQuietTime,
  isTransactional,
  minuteOfDay,
  pushPrefsWithDefaults,
  reviewsDue,
  slotCandidates,
  slotDay,
  stageUpCandidates,
  type GateInput,
  type NotifyCategory,
  type QuietHours,
  type SendCategory,
  type SlotState,
} from '../notify.js';

/** `03 NT-*`, `05 §12`, `07 §10`, T-055: the push rules, pure. */

const DHAKA = 360;
const DAY = 86_400_000;
/** 2026-12-10 00:00 in Dhaka. */
const MIDNIGHT_DHAKA = Date.parse('2026-12-09T18:00:00Z');
const at = (h: number, m = 0, tz = DHAKA, base = '2026-12-10'): number =>
  Date.parse(`${base}T00:00:00Z`) - tz * 60_000 + (h * 60 + m) * 60_000;

const gate = (over: Partial<GateInput> = {}): GateInput => ({
  category: 'practice',
  enabled: true,
  minute: 19 * 60,
  quietHours: null,
  pushesToday: 0,
  categoryRecent: 0,
  ...over,
});

const state = (over: Partial<SlotState> = {}): SlotState => ({
  userId: 'u1',
  nowMs: at(19, 5),
  tzOffsetMinutes: DHAKA,
  reminderMinute: null,
  lastActiveDate: '2026-12-09',
  streakLength: 5,
  dueCount: 0,
  lastReviewAtMs: null,
  prefs: DEFAULT_PUSH_PREFS,
  reviewsRecent: 0,
  ...over,
});

const arbTz = fc.integer({ min: -720, max: 840 });
const arbHour = fc.integer({ min: 0, max: 23 });
const arbQuiet = fc.option(
  fc.record({ startHour: arbHour, endHour: arbHour }) as fc.Arbitrary<QuietHours>,
  { nil: null },
);
const arbNow = fc.integer({ min: Date.parse('2026-01-01'), max: Date.parse('2028-01-01') });
const arbCategory = fc.constantFrom<SendCategory>(...NOTIFY_CATEGORIES, 'billing');

describe('categories and defaults (03 §14)', () => {
  it('is all on except social', () => {
    expect(Object.entries(DEFAULT_PUSH_PREFS).filter(([, on]) => !on)).toEqual([['social', false]]);
  });

  it('lays stored toggles over the defaults and ignores unknown ones', () => {
    const prefs = pushPrefsWithDefaults(
      new Map([
        ['practice', false],
        ['social', true],
        ['billing', false],
        ['nonsense', false],
      ]),
    );
    expect(prefs.practice).toBe(false);
    expect(prefs.social).toBe(true);
    expect(prefs.streak).toBe(true);
    expect(Object.keys(prefs)).toEqual([...NOTIFY_CATEGORIES]);
  });

  it('treats billing, and only billing, as transactional', () => {
    expect(isTransactional('billing')).toBe(true);
    for (const c of NOTIFY_CATEGORIES) expect(isTransactional(c)).toBe(false);
  });

  it('caps reviews at 2 a week and nothing else per category', () => {
    expect(categoryCap('reviews')).toEqual({ max: 2, windowDays: 7 });
    expect(categoryCap('practice')).toBeNull();
  });
});

describe('minuteOfDay and quiet hours', () => {
  it('reads the local minute in any zone', () => {
    expect(minuteOfDay(MIDNIGHT_DHAKA, DHAKA)).toBe(0);
    expect(minuteOfDay(at(20, 30), DHAKA)).toBe(1230);
    // Kathmandu, +05:45, at the same instant as Dhaka midnight: 23:45.
    expect(minuteOfDay(MIDNIGHT_DHAKA, 345)).toBe(23 * 60 + 45);
    expect(minuteOfDay(at(7, 0, -300), -300)).toBe(420);
  });

  it('always keeps 00:00–06:00 quiet', () => {
    expect(isQuietTime(0, null)).toBe(true);
    expect(isQuietTime(359, null)).toBe(true);
    expect(isQuietTime(360, null)).toBe(false);
    expect(isQuietTime(23 * 60, { startHour: 9, endHour: 10 })).toBe(false);
  });

  it('wraps a learner window past midnight, and an equal pair is empty', () => {
    const q = { startHour: 22, endHour: 7 };
    expect(isQuietTime(22 * 60, q)).toBe(true);
    expect(isQuietTime(6 * 60 + 59, q)).toBe(true);
    expect(isQuietTime(7 * 60, q)).toBe(false);
    expect(isQuietTime(21 * 60 + 59, q)).toBe(false);
    expect(isQuietTime(12 * 60, { startHour: 12, endHour: 12 })).toBe(false);
    expect(isQuietTime(12 * 60, { startHour: 12, endHour: 13 })).toBe(true);
  });
});

describe('gatePush — 05 §12 steps 1–3', () => {
  it('sends when nothing stands in the way', () => {
    expect(gatePush(gate())).toEqual({ send: true });
  });

  it('checks preference, then quiet hours, then the cap', () => {
    expect(gatePush(gate({ enabled: false, minute: 60, pushesToday: 9 }))).toEqual({
      send: false,
      reason: 'preference',
    });
    expect(gatePush(gate({ minute: 60, pushesToday: 9 }))).toEqual({
      send: false,
      reason: 'quiet_hours',
    });
    expect(gatePush(gate({ pushesToday: 2 }))).toEqual({ send: false, reason: 'cap' });
  });

  it('caps reviews due at its own weekly count under the central one', () => {
    expect(gatePush(gate({ category: 'reviews', categoryRecent: 2 }))).toEqual({
      send: false,
      reason: 'cap',
    });
    expect(gatePush(gate({ category: 'reviews', categoryRecent: 1 }))).toEqual({ send: true });
  });

  it('lets a transactional message through everything', () => {
    expect(
      gatePush(gate({ category: 'billing', enabled: false, minute: 60, pushesToday: 9 })),
    ).toEqual({ send: true });
  });

  it('property: the central cap is never exceeded, in any order of any candidates', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ category: arbCategory, minute: fc.integer({ min: 0, max: 1439 }) }), {
          maxLength: 40,
        }),
        arbQuiet,
        (attempts, quietHours) => {
          let counted = 0;
          const recent = new Map<SendCategory, number>();
          for (const a of attempts) {
            const d = gatePush({
              category: a.category,
              enabled: true,
              minute: a.minute,
              quietHours,
              pushesToday: counted,
              categoryRecent: recent.get(a.category) ?? 0,
            });
            if (d.send && !isTransactional(a.category)) {
              counted += 1;
              recent.set(a.category, (recent.get(a.category) ?? 0) + 1);
            }
          }
          expect(counted).toBeLessThanOrEqual(C.notify.maxPushPerDay);
        },
      ),
    );
  });

  it('property: nothing non-transactional is sent inside quiet hours, in any zone', () => {
    fc.assert(
      fc.property(arbNow, arbTz, arbQuiet, arbCategory, (now, tz, quietHours, category) => {
        const minute = minuteOfDay(now, tz);
        const d = gatePush(gate({ category, minute, quietHours }));
        if (d.send && !isTransactional(category)) {
          expect(isQuietTime(minute, quietHours)).toBe(false);
          const hour = Math.floor(minute / 60);
          expect(hour >= C.notify.quietStart && hour < C.notify.quietEnd).toBe(false);
          if (quietHours !== null && quietHours.startHour !== quietHours.endHour) {
            const { startHour: s, endHour: e } = quietHours;
            const inside = s < e ? hour >= s && hour < e : hour >= s || hour < e;
            expect(inside).toBe(false);
          }
        }
      }),
    );
  });

  it('property: a learner who opted out of a category never gets it', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<NotifyCategory>(...NOTIFY_CATEGORIES),
        fc.integer({ min: 0, max: 1439 }),
        arbQuiet,
        fc.nat(5),
        fc.nat(5),
        (category, minute, quietHours, pushesToday, categoryRecent) => {
          expect(
            gatePush({ category, enabled: false, minute, quietHours, pushesToday, categoryRecent })
              .send,
          ).toBe(false);
        },
      ),
    );
  });
});

describe('slotDay', () => {
  it('is today inside the window and null outside it', () => {
    expect(slotDay(at(19, 0), DHAKA, 19 * 60)).toBe('2026-12-10');
    expect(slotDay(at(19, 59), DHAKA, 19 * 60)).toBe('2026-12-10');
    expect(slotDay(at(20, 0), DHAKA, 19 * 60)).toBeNull();
    expect(slotDay(at(18, 59), DHAKA, 19 * 60)).toBeNull();
  });

  it('keeps a window that crosses midnight on the day it started', () => {
    const start = 23 * 60 + 30;
    expect(slotDay(at(23, 45), DHAKA, start)).toBe('2026-12-10');
    expect(slotDay(at(0, 15, DHAKA, '2026-12-11'), DHAKA, start)).toBe('2026-12-10');
  });

  it('property: every 15-minute tick in a slot names one day, and each day has one slot', () => {
    fc.assert(
      fc.property(
        arbTz,
        fc.integer({ min: 0, max: 1439 }),
        fc.integer({ min: 0, max: 95 }),
        (tz, start, phase) => {
          const t0 = Date.parse('2026-12-01T00:00:00Z') + phase * 60_000;
          const ticksByDay = new Map<string, number[]>();
          for (let i = 0; i < 96 * 4; i++) {
            const t = t0 + i * 15 * 60_000;
            const d = slotDay(t, tz, start);
            if (d === null) continue;
            ticksByDay.set(d, [...(ticksByDay.get(d) ?? []), t]);
          }
          for (const ticks of ticksByDay.values()) {
            const span = (ticks.at(-1) as number) - (ticks[0] as number);
            expect(span).toBeLessThan(C.notify.slotWindowMinutes * 60_000);
          }
          const days = [...ticksByDay.keys()].sort();
          for (let i = 1; i < days.length; i++) {
            expect(days[i]).toBe(addDays(days[i - 1] as string, 1));
          }
        },
      ),
    );
  });
});

describe('slotCandidates — NT-1, NT-2, NT-4', () => {
  it('sends the practice reminder at 19:00 by default, with a stable variant', () => {
    const [c, ...rest] = slotCandidates(state());
    expect(rest).toEqual([]);
    expect(c).toMatchObject({
      category: 'practice',
      template: 'practice',
      dedupeKey: 'reminder:2026-12-10',
      link: '/',
    });
    expect(c?.variant).toBeGreaterThanOrEqual(1);
    expect(c?.variant).toBeLessThanOrEqual(C.notify.practiceVariants);
    expect(slotCandidates(state({ nowMs: at(19, 50) }))[0]?.variant).toBe(c?.variant);
  });

  it("uses the learner's reminder time", () => {
    expect(slotCandidates(state({ reminderMinute: 8 * 60 + 30 }))).toEqual([]);
    const c = slotCandidates(state({ reminderMinute: 8 * 60 + 30, nowMs: at(8, 45) }));
    expect(c.map((x) => x.dedupeKey)).toEqual(['reminder:2026-12-10']);
  });

  it('skips the reminder for a learner already active today', () => {
    expect(slotCandidates(state({ lastActiveDate: '2026-12-10' }))).toEqual([]);
  });

  it('sends reviews due instead, when 20 are due and nothing was reviewed for 2 days', () => {
    const due = { dueCount: 20, lastReviewAtMs: at(19, 5) - 2 * DAY };
    const [c] = slotCandidates(state(due));
    expect(c).toMatchObject({
      category: 'reviews',
      template: 'reviews_due',
      dedupeKey: 'reminder:2026-12-10',
      values: { count: 20 },
      link: '/review',
    });
    expect(slotCandidates(state({ ...due, dueCount: 19 }))[0]?.template).toBe('practice');
    expect(
      slotCandidates(state({ ...due, lastReviewAtMs: at(19, 5) - 2 * DAY + 1 }))[0]?.template,
    ).toBe('practice');
    expect(slotCandidates(state({ ...due, reviewsRecent: 2 }))[0]?.template).toBe('practice');
    expect(
      slotCandidates(state({ ...due, prefs: { ...DEFAULT_PUSH_PREFS, reviews: false } }))[0]
        ?.template,
    ).toBe('practice');
  });

  it('reads a learner who never reviewed as idle', () => {
    expect(reviewsDue({ dueCount: 25, lastReviewAtMs: null, nowMs: 0 })).toBe(true);
  });

  it('warns a live streak of 3+ at 20:30 when today is not done', () => {
    const c = slotCandidates(state({ nowMs: at(20, 30), streakLength: 3 }));
    expect(c).toEqual([
      {
        category: 'streak',
        template: 'streak_risk',
        dedupeKey: 'streak_risk:2026-12-10',
        variant: null,
        values: { count: 3 },
        link: '/',
      },
    ]);
  });

  it('does not warn a short, a dead or a done streak, nor outside the slot', () => {
    expect(slotCandidates(state({ nowMs: at(20, 30), streakLength: 2 }))).toEqual([]);
    expect(slotCandidates(state({ nowMs: at(20, 30), lastActiveDate: '2026-12-08' }))).toEqual([]);
    expect(slotCandidates(state({ nowMs: at(20, 30), lastActiveDate: '2026-12-10' }))).toEqual([]);
    expect(slotCandidates(state({ nowMs: at(21, 30) }))).toEqual([]);
  });

  it("warns at 20:30 in the learner's own zone", () => {
    const west = -300;
    const c = slotCandidates(
      state({ tzOffsetMinutes: west, nowMs: at(20, 40, west), lastActiveDate: '2026-12-09' }),
    );
    expect(c.map((x) => x.dedupeKey)).toEqual(['streak_risk:2026-12-10']);
  });

  it('puts the streak warning first when both slots coincide', () => {
    const c = slotCandidates(state({ nowMs: at(20, 30), reminderMinute: 20 * 60 + 15 }));
    expect(c.map((x) => x.template)).toEqual(['streak_risk', 'practice']);
  });
});

describe('stageUpCandidates — NT-5', () => {
  it('announces a stage reached inside the window, once per tree and stage', () => {
    const c = stageUpCandidates([
      { treeId: 't1', species: 'hijol', gp: 70, gpInWindow: 20 },
      { treeId: 't2', species: 'koroch', gp: 300, gpInWindow: 50 },
      { treeId: 't3', species: 'bot', gp: 650, gpInWindow: 600 },
    ]);
    expect(c).toEqual([
      {
        category: 'tree',
        template: 'tree_stage',
        dedupeKey: 'tree_stage:t1:1',
        variant: null,
        values: { species: 'hijol', stage: 1 },
        link: '/forest/t1',
      },
      {
        category: 'tree',
        template: 'tree_stage',
        dedupeKey: 'tree_stage:t3:3',
        variant: null,
        values: { species: 'bot', stage: 3 },
        link: '/forest/t3',
      },
    ]);
  });

  it('never announces a stage for a window without growth', () => {
    fc.assert(
      fc.property(fc.nat(3000), (gp) => {
        expect(stageUpCandidates([{ treeId: 't', species: 'hijol', gp, gpInWindow: 0 }])).toEqual(
          [],
        );
      }),
    );
  });
});
