import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Band } from '../../ability/types.js';
import { C, QUEST_METRICS } from '../../constants.js';
import {
  dailyQuestSeed,
  drawDailyQuests,
  type DrawDailyQuestsInput,
  type QuestCandidate,
  type QuestSkill,
  type QuestSlot,
} from '../quests.js';

const SLOT_ORDER = ['volume', 'skill', 'quality_social'] as const satisfies readonly QuestSlot[];

const BAND_RANK: Record<Band, number> = { beginner: 0, medium: 1, advanced: 2 };

function quest(
  over: Partial<QuestCandidate> & Pick<QuestCandidate, 'id' | 'metric'>,
): QuestCandidate {
  return { slug: over.id, weight: 1, minBand: null, ...over };
}

function input(over: Partial<DrawDailyQuestsInput> = {}): DrawDailyQuestsInput {
  return {
    pool: [],
    band: 'beginner',
    weakestSkill: null,
    followCount: 0,
    failedTwiceIds: [],
    seed: 'seed',
    ...over,
  };
}

function ids(draw: ReturnType<typeof drawDailyQuests>): string[] {
  return draw.quests.map((d) => d.quest.id);
}

describe('dailyQuestSeed', () => {
  it('is the learner id and the local date, so both runtimes build the same seed', () => {
    expect(dailyQuestSeed('user-1', '2026-11-17')).toBe('user-1:2026-11-17');
    expect(dailyQuestSeed('user-1', '2026-11-17')).toBe(dailyQuestSeed('user-1', '2026-11-17'));
    expect(dailyQuestSeed('user-1', '2026-11-17')).not.toBe(dailyQuestSeed('user-2', '2026-11-17'));
    expect(dailyQuestSeed('user-1', '2026-11-17')).not.toBe(dailyQuestSeed('user-1', '2026-11-18'));
  });
});

describe('drawDailyQuests — 07 §9.6', () => {
  it('draws one quest per slot, in slot order, when every slot has a candidate', () => {
    const draw = drawDailyQuests(
      input({
        pool: [
          quest({ id: 'q', metric: 'perfect_lesson' }),
          quest({ id: 's', metric: 'writing_attempts' }),
          quest({ id: 'v', metric: 'minutes' }),
        ],
        weakestSkill: 'writing',
      }),
    );
    expect(draw.quests.map((d) => d.slot)).toEqual(['volume', 'skill', 'quality_social']);
    expect(ids(draw)).toEqual(['v', 's', 'q']);
    expect(draw.emptySlots).toEqual([]);
  });

  it('returns the pool object itself, slug included', () => {
    const only = quest({ id: 'v', metric: 'lessons', slug: 'three-lessons' });
    const draw = drawDailyQuests(input({ pool: [only] }));
    expect(draw.quests[0]?.quest).toBe(only);
  });

  it('does not mutate the pool', () => {
    const pool = [
      quest({ id: 'b', metric: 'xp', weight: 2 }),
      quest({ id: 'a', metric: 'lessons', weight: 1 }),
      quest({ id: 's', metric: 'reviews' }),
    ];
    const before = pool.map((q) => ({ ...q }));
    drawDailyQuests(input({ pool, seed: 'mutate' }));
    expect(pool).toEqual(before);
  });

  it('is deterministic for one learner-day', () => {
    const args = input({
      pool: [
        quest({ id: 'v1', metric: 'lessons', weight: 1 }),
        quest({ id: 'v2', metric: 'xp', weight: 2 }),
        quest({ id: 's1', metric: 'speaking_attempts', weight: 1 }),
        quest({ id: 's2', metric: 'listening_attempts', weight: 1 }),
        quest({ id: 'q1', metric: 'accuracy', weight: 1 }),
        quest({ id: 'q2', metric: 'friend_beat', weight: 1 }),
      ],
      weakestSkill: 'speaking',
      followCount: 3,
      seed: dailyQuestSeed('user-1', '2026-11-17'),
    });
    expect(drawDailyQuests(args)).toEqual(drawDailyQuests(args));
  });

  it('does not depend on the order the pool was loaded in', () => {
    const pool = [
      quest({ id: 'b', metric: 'lessons', weight: 1 }),
      quest({ id: 'a', metric: 'xp', weight: 3 }),
      quest({ id: 's', metric: 'reviews', weight: 2 }),
      quest({ id: 'q', metric: 'accuracy', weight: 4 }),
    ];
    const forward = drawDailyQuests(input({ pool, seed: 'order' }));
    const backward = drawDailyQuests(input({ pool: [...pool].reverse(), seed: 'order' }));
    expect(ids(forward)).toEqual(ids(backward));
  });

  it('assigns every known metric to its slot', () => {
    const cases: Array<[string, QuestSlot]> = [
      ['lessons', 'volume'],
      ['xp', 'volume'],
      ['minutes', 'volume'],
      ['speaking_attempts', 'skill'],
      ['listening_attempts', 'skill'],
      ['writing_attempts', 'skill'],
      ['reviews', 'skill'],
      ['accuracy', 'quality_social'],
      ['perfect_lesson', 'quality_social'],
      ['mistake_ledger_clear', 'quality_social'],
      ['friend_beat', 'quality_social'],
    ];
    for (const [metric, slot] of cases) {
      const draw = drawDailyQuests(
        input({
          pool: [quest({ id: metric, metric })],
          band: 'advanced',
          followCount: 1,
          seed: 'slot',
        }),
      );
      expect(draw.quests).toHaveLength(1);
      expect(draw.quests[0]?.slot).toBe(slot);
      expect(draw.quests[0]?.quest.metric).toBe(metric);
    }
  });

  it('draws a quest only when the learner is at or above its minimum band', () => {
    const bands = ['beginner', 'medium', 'advanced'] as const;
    for (const band of bands) {
      for (const minBand of [null, ...bands] as const) {
        const draw = drawDailyQuests(
          input({ pool: [quest({ id: 'v', metric: 'lessons', minBand })], band }),
        );
        const allowed = minBand === null || BAND_RANK[band] >= BAND_RANK[minBand];
        if (allowed) {
          expect(ids(draw)).toEqual(['v']);
        } else {
          expect(draw.quests).toEqual([]);
          expect(draw.emptySlots).toContain('volume');
        }
      }
    }
  });

  it('excludes a quest the learner failed twice in the last 7 days', () => {
    const draw = drawDailyQuests(
      input({
        pool: [
          quest({ id: 'drop', metric: 'xp', weight: 100 }),
          quest({ id: 'keep', metric: 'lessons', weight: 1 }),
          quest({ id: 's', metric: 'reviews' }),
          quest({ id: 'q', metric: 'accuracy' }),
        ],
        failedTwiceIds: ['drop', 'drop'],
      }),
    );
    expect(ids(draw)).toContain('keep');
    expect(ids(draw)).not.toContain('drop');
    expect(draw.quests.find((d) => d.slot === 'volume')?.quest.id).toBe('keep');
  });

  it('leaves the slot empty when its only quest was failed twice', () => {
    const draw = drawDailyQuests(
      input({
        pool: [quest({ id: 'drop', metric: 'lessons' })],
        failedTwiceIds: ['drop'],
      }),
    );
    expect(draw.quests).toEqual([]);
    expect(draw.emptySlots).toContain('volume');
  });

  it('skips social quests at 0 follows, and still fills the slot from quality', () => {
    const draw = drawDailyQuests(
      input({
        pool: [
          quest({ id: 'beat', metric: 'friend_beat', weight: 100 }),
          quest({ id: 'acc', metric: 'accuracy', weight: 1 }),
        ],
        followCount: 0,
      }),
    );
    expect(ids(draw)).toEqual(['acc']);
    expect(draw.quests[0]?.slot).toBe('quality_social');
  });

  it('treats a negative follow count the same as none', () => {
    const draw = drawDailyQuests(
      input({
        pool: [quest({ id: 'beat', metric: 'friend_beat', weight: 5 })],
        followCount: -1,
      }),
    );
    expect(draw.quests).toEqual([]);
    expect(draw.emptySlots).toContain('quality_social');
  });

  it('leaves the quality/social slot empty when the only candidate is social and nobody is followed', () => {
    const draw = drawDailyQuests(
      input({ pool: [quest({ id: 'beat', metric: 'friend_beat' })], followCount: 0 }),
    );
    expect(draw.quests).toEqual([]);
    expect(draw.emptySlots).toEqual(['volume', 'skill', 'quality_social']);
  });

  it('can draw a social quest once the learner follows someone', () => {
    const draw = drawDailyQuests(
      input({ pool: [quest({ id: 'beat', metric: 'friend_beat' })], followCount: 1 }),
    );
    expect(ids(draw)).toEqual(['beat']);
  });

  it('names the empty slot and does not backfill it from another category', () => {
    const draw = drawDailyQuests(
      input({
        pool: [
          quest({ id: 'v1', metric: 'lessons' }),
          quest({ id: 'v2', metric: 'xp' }),
          quest({ id: 'v3', metric: 'minutes' }),
        ],
        seed: 'only-volume',
      }),
    );
    expect(draw.quests).toHaveLength(1);
    expect(draw.quests[0]?.slot).toBe('volume');
    expect(draw.emptySlots).toEqual(['skill', 'quality_social']);
  });

  it('keeps slot order when the first slot is the empty one', () => {
    const draw = drawDailyQuests(
      input({
        pool: [
          quest({ id: 's', metric: 'reviews' }),
          quest({ id: 'q', metric: 'mistake_ledger_clear' }),
        ],
      }),
    );
    expect(draw.quests.map((d) => d.slot)).toEqual(['skill', 'quality_social']);
    expect(draw.emptySlots).toEqual(['volume']);
  });

  it('never draws an unknown metric', () => {
    const draw = drawDailyQuests(
      input({
        pool: [
          quest({ id: 'nope', metric: 'tournament_played', weight: 100 }),
          quest({ id: 'yes', metric: 'lessons', weight: 1 }),
        ],
      }),
    );
    expect(ids(draw)).toEqual(['yes']);
  });

  it('never draws weight 0, a negative weight, or a non-finite weight', () => {
    const draw = drawDailyQuests(
      input({
        pool: [
          quest({ id: 'zero', metric: 'lessons', weight: 0 }),
          quest({ id: 'neg', metric: 'xp', weight: -3 }),
          quest({ id: 'nan', metric: 'minutes', weight: Number.NaN }),
          quest({ id: 'inf', metric: 'reviews', weight: Number.POSITIVE_INFINITY }),
          quest({ id: 'ok', metric: 'accuracy', weight: 1 }),
        ],
      }),
    );
    expect(ids(draw)).toEqual(['ok']);
  });

  it('draws one quest when two copies in a slot share an id', () => {
    // Same id, both volume: the id comparator returns equal and the stable sort
    // keeps the loaded order. The draw still returns only one of them.
    const first = quest({ id: 'a', metric: 'lessons', slug: 'first' });
    const second = quest({ id: 'a', metric: 'xp', slug: 'second' });
    const draw = drawDailyQuests(input({ pool: [first, second], seed: 'tie' }));
    expect(draw.quests).toHaveLength(1);
    expect(draw.quests[0]?.slot).toBe('volume');
    expect([first, second]).toContain(draw.quests[0]?.quest);
  });

  it('draws a quest id at most once, even if the pool lists it under two metrics', () => {
    const draw = drawDailyQuests(
      input({
        pool: [
          quest({ id: 'same', metric: 'lessons' }),
          quest({ id: 'same', metric: 'reviews' }),
          quest({ id: 'q', metric: 'accuracy' }),
        ],
        seed: 'dup',
      }),
    );
    expect(new Set(ids(draw)).size).toBe(ids(draw).length);
    expect(draw.quests.find((d) => d.slot === 'volume')?.quest.id).toBe('same');
    expect(draw.emptySlots).toContain('skill');
    expect(draw.quests.find((d) => d.slot === 'quality_social')?.quest.id).toBe('q');
  });

  it('still draws a skill quest when nothing matches the weakest skill', () => {
    const draw = drawDailyQuests(
      input({
        pool: [quest({ id: 'listen', metric: 'listening_attempts' })],
        weakestSkill: 'speaking',
      }),
    );
    expect(ids(draw)).toEqual(['listen']);
  });

  it('still draws a skill quest when the weakest skill is unknown', () => {
    const draw = drawDailyQuests(
      input({
        pool: [quest({ id: 'listen', metric: 'listening_attempts' })],
        weakestSkill: null,
      }),
    );
    expect(ids(draw)).toEqual(['listen']);
  });

  it('can land on either quest when two in a slot share a weight', () => {
    // Equal weights, canonical id order: 'a' is the first interval, 'z' the last.
    // Both have to be reachable or the walk is ignoring one end.
    const pool = [
      quest({ id: 'z', metric: 'xp', weight: 1 }),
      quest({ id: 'a', metric: 'lessons', weight: 1 }),
    ];
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const id = drawDailyQuests(input({ pool, seed: `end-${i}` })).quests[0]?.quest.id;
      if (id !== undefined) seen.add(id);
    }
    expect(seen).toEqual(new Set(['a', 'z']));
  });
});

describe('drawDailyQuests — properties', () => {
  const metrics = [
    'lessons',
    'xp',
    'minutes',
    'speaking_attempts',
    'listening_attempts',
    'writing_attempts',
    'reviews',
    'accuracy',
    'perfect_lesson',
    'mistake_ledger_clear',
    'friend_beat',
    'tournament_played',
  ] as const;
  const bandArb = fc.constantFrom<Band>('beginner', 'medium', 'advanced');
  const skillArb = fc.constantFrom<QuestSkill | null>(
    'speaking',
    'listening',
    'writing',
    'review',
    null,
  );
  const minBandArb = fc.constantFrom<Band | null>('beginner', 'medium', 'advanced', null);

  const poolArb = fc
    .array(
      fc.record({
        slug: fc.string({ minLength: 1, maxLength: 12 }),
        metric: fc.constantFrom(...metrics),
        weight: fc.integer({ min: -1, max: 6 }),
        minBand: minBandArb,
      }),
      { maxLength: 18 },
    )
    .map((rows) => rows.map((row, i) => ({ ...row, id: `q${i}` })));

  const inputArb: fc.Arbitrary<DrawDailyQuestsInput> = fc.record({
    pool: poolArb,
    band: bandArb,
    weakestSkill: skillArb,
    followCount: fc.integer({ min: -1, max: 4 }),
    failedTwiceIds: fc.array(
      fc.integer({ min: 0, max: 17 }).map((n) => `q${n}`),
      { maxLength: 6 },
    ),
    seed: fc.string({ maxLength: 24 }),
  });

  function slotOf(metric: string): QuestSlot | undefined {
    if (!Object.hasOwn(QUEST_METRICS, metric)) return undefined;
    const entry = QUEST_METRICS[metric as keyof typeof QUEST_METRICS];
    if (entry.category === 'quality' || entry.category === 'social') return 'quality_social';
    return entry.category;
  }

  function eligible(q: QuestCandidate, args: DrawDailyQuestsInput): boolean {
    if (!Number.isFinite(q.weight) || q.weight <= 0) return false;
    if (args.failedTwiceIds.includes(q.id)) return false;
    if (!Object.hasOwn(QUEST_METRICS, q.metric)) return false;
    const entry = QUEST_METRICS[q.metric as keyof typeof QUEST_METRICS];
    if (entry.category === 'social' && !(args.followCount > 0)) return false;
    if (q.minBand !== null && BAND_RANK[args.band] < BAND_RANK[q.minBand]) return false;
    return true;
  }

  it('repeats exactly, for the same input and the same seed', () => {
    fc.assert(
      fc.property(inputArb, (args) => {
        expect(drawDailyQuests(args)).toEqual(drawDailyQuests(args));
        const flipped = { ...args, pool: [...args.pool].reverse() };
        expect(ids(drawDailyQuests(args))).toEqual(ids(drawDailyQuests(flipped)));
      }),
    );
  });

  it('never exceeds one per slot, never duplicates an id, and never exceeds 3', () => {
    fc.assert(
      fc.property(inputArb, (args) => {
        const draw = drawDailyQuests(args);
        expect(draw.quests.length).toBeLessThanOrEqual(3);
        expect(draw.quests.length + draw.emptySlots.length).toBe(SLOT_ORDER.length);
        expect(new Set(ids(draw)).size).toBe(draw.quests.length);

        const seen = new Set<QuestSlot>();
        for (const drawn of draw.quests) {
          expect(seen.has(drawn.slot)).toBe(false);
          seen.add(drawn.slot);
          expect(args.pool).toContain(drawn.quest);
          expect(eligible(drawn.quest, args)).toBe(true);
          expect(slotOf(drawn.quest.metric)).toBe(drawn.slot);
        }
        for (const slot of draw.emptySlots) expect(seen.has(slot)).toBe(false);

        const drawnAt = draw.quests.map((d) => SLOT_ORDER.indexOf(d.slot));
        const emptyAt = draw.emptySlots.map((s) => SLOT_ORDER.indexOf(s));
        expect([...drawnAt].sort((a, b) => a - b)).toEqual(drawnAt);
        expect([...emptyAt].sort((a, b) => a - b)).toEqual(emptyAt);
      }),
    );
  });

  it('draws exactly 3 whenever each slot has an eligible quest', () => {
    fc.assert(
      fc.property(inputArb, (args) => {
        const covered = new Set<QuestSlot>();
        for (const q of args.pool) {
          if (!eligible(q, args)) continue;
          const slot = slotOf(q.metric);
          if (slot !== undefined) covered.add(slot);
        }
        if (covered.size !== SLOT_ORDER.length) return;
        const draw = drawDailyQuests(args);
        expect(draw.quests).toHaveLength(3);
        expect(draw.emptySlots).toEqual([]);
      }),
    );
  });

  it('draws exactly 3 when each slot is handed at least one eligible quest', () => {
    const volumeMetric = fc.constantFrom('lessons', 'xp', 'minutes');
    const skillMetric = fc.constantFrom(
      'speaking_attempts',
      'listening_attempts',
      'writing_attempts',
      'reviews',
    );
    const qualityMetric = fc.constantFrom('accuracy', 'perfect_lesson', 'mistake_ledger_clear');

    fc.assert(
      fc.property(
        fc.record({
          volume: volumeMetric,
          skill: skillMetric,
          quality: qualityMetric,
          band: bandArb,
          weakestSkill: skillArb,
          seed: fc.string({ maxLength: 20 }),
          extra: fc.array(
            fc.record({
              metric: fc.constantFrom(...metrics),
              weight: fc.integer({ min: -1, max: 5 }),
              minBand: minBandArb,
            }),
            { maxLength: 8 },
          ),
        }),
        ({ volume, skill, quality, band, weakestSkill, seed, extra }) => {
          const pool = [
            quest({ id: 'v', metric: volume }),
            quest({ id: 's', metric: skill }),
            quest({ id: 'q', metric: quality }),
            ...extra.map((row, i) => quest({ id: `e${i}`, ...row })),
          ];
          const draw = drawDailyQuests(
            input({ pool, band, weakestSkill, followCount: 0, failedTwiceIds: [], seed }),
          );
          expect(draw.quests).toHaveLength(3);
          expect(draw.emptySlots).toEqual([]);
          expect(new Set(draw.quests.map((d) => d.slot)).size).toBe(3);
        },
      ),
    );
  });

  it('draws the weakest skill about twice as often when the two weights are equal', () => {
    // TODO(spec): the magnitude is the constant, pinned at 2. Expected rate is
    // m / (m + 1) = 2/3. The bounds sit many standard deviations out at n = 3000
    // (a missing bias lands near 1/2 and fails; a 4× bias lands near 4/5 and fails)
    // and far enough in that mulberry32 over this fixed seed list cannot flake.
    expect(C.quests.weakestSkillWeightMultiplier).toBe(2);
    const pool = [
      quest({ id: 'speak', metric: 'speaking_attempts', weight: 1 }),
      quest({ id: 'listen', metric: 'listening_attempts', weight: 1 }),
    ];
    const n = 3000;
    let speak = 0;
    for (let i = 0; i < n; i++) {
      const draw = drawDailyQuests(
        input({
          pool,
          weakestSkill: 'speaking',
          seed: `bias-${i}`,
        }),
      );
      if (draw.quests.find((d) => d.slot === 'skill')?.quest.id === 'speak') speak += 1;
    }
    const rate = speak / n;
    expect(rate).toBeGreaterThan(0.58);
    expect(rate).toBeLessThan(0.76);
  });
});
