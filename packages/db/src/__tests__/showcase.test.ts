import { beforeAll, describe, expect, it } from 'vitest';
import { and, count, eq, inArray } from 'drizzle-orm';
import { MVP_EXERCISE_TYPES } from '@boro/schemas';
import { createDb, type Database } from '../client.js';
import { exercises, lessonVersions, lessons } from '../schema/curriculum.js';
import { srsCards } from '../schema/learning.js';
import { loadUnitPack } from '../queries/lessonPack.js';
import { loadPath } from '../queries/path.js';
import { SEED_IDS } from '../seed/mvp.js';
import { seedReviewCard, seedReviewLearner, type ReviewCardSeed } from '../seed/review.js';
import {
  SHOWCASE_IDS,
  SHOWCASE_SKIPPED_TYPES,
  SHOWCASE_TYPES,
  makeCardsDue,
  seedShowcase,
  showcasePlan,
} from '../seed/showcase.js';
import { SHOWCASE_PLACEMENT_IDS, showcasePlacementPlan } from '../seed/showcasePlacement.js';

describe('showcase fixture — the plan', () => {
  const plan = showcasePlan();
  const allLessons = plan.units.flatMap((u) => u.lessons);
  const allItems = allLessons.flatMap((l) => l.items);

  it('is three units of four lessons and a checkpoint', () => {
    expect(plan.units.map((u) => u.lessons.map((l) => l.kind))).toEqual(
      Array.from({ length: 3 }, () => ['lesson', 'lesson', 'lesson', 'lesson', 'checkpoint']),
    );
    expect(plan.units.map((u) => u.ordinal)).toEqual([2, 3, 4]);
    expect(plan.units.map((u) => u.id)).toEqual([...SHOWCASE_IDS.units]);
  });

  it('covers every MVP type except the two that need audio, all in the first lesson', () => {
    expect([...SHOWCASE_TYPES, ...SHOWCASE_SKIPPED_TYPES].sort()).toEqual(
      [...MVP_EXERCISE_TYPES].sort(),
    );
    const sampler = allLessons.find((l) => l.id === SHOWCASE_IDS.samplerLesson);
    expect(new Set(sampler?.items.map((i) => i.type))).toEqual(new Set(SHOWCASE_TYPES));
    expect(allItems.some((i) => i.type === 'fill_blank' && 'chips' in i.payload)).toBe(true);
    expect(allItems.some((i) => i.type === 'fill_blank' && !('chips' in i.payload))).toBe(true);
  });

  it('gives every id once and every item an answer and a sense', () => {
    const ids = [
      ...plan.units.map((u) => u.id),
      ...allLessons.map((l) => l.id),
      ...allItems.map((i) => i.id),
      ...plan.words.flatMap((w) => [w.id, w.senseId]),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of allItems) {
      expect(plan.answers.get(item.id)).toEqual(item.answer);
      expect(plan.words.some((w) => w.senseId === item.senseId)).toBe(true);
    }
  });

  it('has every checkpoint word taught by a lesson of its unit (GQ25 repair)', () => {
    for (const unit of plan.units) {
      const taught = new Set(
        unit.lessons.flatMap((l) =>
          l.words.filter((w) => w.role === 'teaches').map((w) => w.wordId),
        ),
      );
      const checkpoint = unit.lessons.find((l) => l.kind === 'checkpoint');
      for (const item of checkpoint?.items ?? []) expect(taught.has(item.wordId)).toBe(true);
    }
  });

  it('answers an error_correct item on whole words of its sentence', () => {
    for (const item of allItems.filter((i) => i.type === 'error_correct')) {
      const sentence = item.payload['sentence'] as string;
      const span = (item.answerKey['span'] ?? { start: -1, end: -1 }) as {
        start: number;
        end: number;
      };
      expect([' ', undefined]).toContain(sentence[span.start - 1]);
      expect([' ', undefined]).toContain(sentence[span.end]);
    }
  });
});

// Applied and played end to end in the API suite (`placement.spec.ts`), which owns the
// live placement form; a live exam from this package's suite could race it.
describe('showcase placement form — the plan', () => {
  const plan = showcasePlacementPlan();

  it('is fifteen items in form order, easy to hard, three per step', () => {
    expect(plan.map((i) => i.ordinal)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    const steps = Array.from({ length: 5 }, (_, s) => plan.slice(s * 3, s * 3 + 3));
    expect(steps.map((step) => new Set(step.map((i) => i.type)).size)).toEqual([1, 1, 1, 1, 1]);
  });

  it('gives every id once, apart from the showcase lessons, and every item its answer', () => {
    const ids = [
      SHOWCASE_PLACEMENT_IDS.exam,
      SHOWCASE_PLACEMENT_IDS.section,
      ...plan.map((i) => i.id),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    const lessonItems = new Set(showcasePlan().answers.keys());
    for (const item of plan) {
      expect(lessonItems.has(item.id)).toBe(false);
      expect(item.answerKey['exerciseId']).toBe(item.id);
    }
  });

  it('uses only types the server grades and the app draws, never audio', () => {
    const allowed = new Set<string>(SHOWCASE_TYPES);
    for (const item of plan) expect(allowed.has(item.type)).toBe(true);
  });
});

/** Against a real Postgres, like the other `packages/db` suites; skipped without one. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('showcase.test: DATABASE_URL is not set — the database suite was SKIPPED.');
}

describeDb('showcase fixture — applied', () => {
  let db: Database;
  const plan = showcasePlan();
  const lessonIds = plan.units.flatMap((u) => u.lessons.map((l) => l.id));

  const snapshotCount = async (): Promise<number> => {
    const [row] = await db
      .select({ n: count() })
      .from(lessonVersions)
      .where(inArray(lessonVersions.lessonId, lessonIds));
    return row?.n ?? 0;
  };

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedShowcase(db);
  }, 60_000);

  // No teardown: a delete that reaches a ledger row is rejected (`seed/mvp.ts`, DBQ5).

  it('is idempotent: a re-run adds no row and publishes nothing', async () => {
    const before = await snapshotCount();
    const again = await seedShowcase(db);
    expect(again).toEqual({ units: 3, lessons: 15, exercises: plan.answers.size, published: 0 });
    expect(await snapshotCount()).toBe(before);
    const [items] = await db
      .select({ n: count() })
      .from(exercises)
      .where(and(inArray(exercises.lessonId, lessonIds), eq(exercises.status, 'live')));
    expect(items?.n).toBe(plan.answers.size);
  });

  it('publishes every lesson, and the lesson points at its newest snapshot', async () => {
    for (const unitId of SHOWCASE_IDS.units) {
      const pack = await loadUnitPack(db, unitId);
      expect(pack?.lessons.map((l) => l.ordinal)).toEqual([1, 2, 3, 4, 5]);
      for (const l of pack?.lessons ?? []) {
        const [row] = await db
          .select({ v: lessons.currentVersion })
          .from(lessons)
          .where(eq(lessons.id, l.lessonId));
        expect(row?.v).toBe(l.version);
        const expected = plan.units.flatMap((u) => u.lessons).find((x) => x.id === l.lessonId);
        expect((l.payload as { exercises: unknown[] }).exercises).toHaveLength(
          expected?.items.length ?? -1,
        );
      }
      expect(pack?.titles.get(pack.lessons[0]?.lessonId ?? '')).toMatchObject({
        bn: expect.any(String),
        en: expect.any(String),
      });
    }
  });

  it('puts the units on the path after the T-008 unit, titled in both languages', async () => {
    const learner = await seedReviewLearner(db);
    const { units, titles } = await loadPath(db, learner);
    const ids = units.map((u) => u.id);
    // Other suites' courses share the path in a test database, so only the order is
    // asserted: the T-008 unit, then the three showcase units.
    const at = [SEED_IDS.unit, ...SHOWCASE_IDS.units].map((id) => ids.indexOf(id));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    for (const id of SHOWCASE_IDS.units) {
      expect(titles.get(id)).toMatchObject({ bn: expect.any(String), en: expect.any(String) });
    }
  });

  it('makes only reviewed, unsuspended cards of that learner due', async () => {
    const learner = await seedReviewLearner(db);
    const other = await seedReviewLearner(db);
    const [s1, s2, s3] = plan.words.map((w) => w.senseId);
    const future = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const reviewed = new Date(Date.now() - 86_400_000).toISOString();
    const card = (
      userId: string,
      wordSenseId: string | undefined,
      extra: Partial<ReviewCardSeed>,
    ): Promise<string> =>
      seedReviewCard(db, { ...extra, userId, wordSenseId: wordSenseId ?? null });
    const due = await card(learner, s1, { dueAt: future, lastReviewAt: reviewed });
    const suspended = await card(learner, s2, {
      dueAt: future,
      lastReviewAt: reviewed,
      suspendedAt: reviewed,
    });
    const fresh = await card(learner, s3, { state: 'new' });
    const othersCard = await card(other, s1, { dueAt: future, lastReviewAt: reviewed });

    const at = new Date(Date.now() - 60_000).toISOString();
    expect(await makeCardsDue(db, learner, at)).toBe(1);

    const rows = await db
      .select({ id: srsCards.id, dueAt: srsCards.dueAt })
      .from(srsCards)
      .where(inArray(srsCards.id, [due, suspended, fresh, othersCard]));
    const dueAt = new Map(rows.map((r) => [r.id, r.dueAt === null ? null : Date.parse(r.dueAt)]));
    expect(dueAt.get(due)).toBe(Date.parse(at));
    expect(dueAt.get(suspended)).toBe(Date.parse(future));
    expect(dueAt.get(fresh)).toBeNull();
    expect(dueAt.get(othersCard)).toBe(Date.parse(future));
  });
});
