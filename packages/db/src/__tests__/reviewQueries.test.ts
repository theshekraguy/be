import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { SEED_IDS, seedLearner, seedMvp } from '../seed/mvp.js';
import {
  seedReviewCard,
  seedReviewExercise,
  seedReviewLearner,
  seedReviewSense,
  seedReviewSkill,
  setLearnerReviewContext,
} from '../seed/review.js';
import {
  countIntroducedBetween,
  countNewCards,
  findReviewLearner,
  listDueCards,
  listReviewExercises,
} from '../queries/review.js';

/**
 * The review-queue reads, against a real Postgres. Skips loudly without one.
 *
 * What a mock cannot show: the partial due index's state filter, `suspended_at`
 * kept off that index, `IN ()` not being sent for an empty target list, and a
 * citext-free timezone read. Fresh ids throughout — the append-only trigger means
 * there is no teardown.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;

if (DATABASE_URL === undefined) {
  console.warn('reviewQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

const NOW = '2026-11-18T02:00:00.000Z';
const DAY = 86_400_000;
const at = (plusMs: number): string => new Date(Date.parse(NOW) + plusMs).toISOString();

describeDb('review queries', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  afterAll(async () => {
    // No teardown. See DBQ5 in `06 §17`.
  });

  describe('findReviewLearner', () => {
    it('returns the zone and the goal, and null for an unknown id', async () => {
      const userId = await seedReviewLearner(db, {
        timezone: 'America/Los_Angeles',
        dailyGoalXp: 110,
      });
      expect(await findReviewLearner(db, userId)).toEqual({
        timezone: 'America/Los_Angeles',
        dailyGoalXp: 110,
      });
      expect(await findReviewLearner(db, randomUUID())).toBeNull();
    });

    it('reports a null goal when the profile row was never written', async () => {
      const userId = await seedLearner(db, randomUUID());
      expect(await findReviewLearner(db, userId)).toEqual({
        timezone: 'Asia/Dhaka',
        dailyGoalXp: null,
      });
    });

    it('updates the zone and the goal independently', async () => {
      const userId = await seedReviewLearner(db, { timezone: 'Asia/Dhaka', dailyGoalXp: 50 });
      await setLearnerReviewContext(db, userId, { timezone: 'UTC' });
      expect(await findReviewLearner(db, userId)).toMatchObject({
        timezone: 'UTC',
        dailyGoalXp: 50,
      });
      await setLearnerReviewContext(db, userId, { dailyGoalXp: 25 });
      expect(await findReviewLearner(db, userId)).toMatchObject({
        timezone: 'UTC',
        dailyGoalXp: 25,
      });
    });
  });

  describe('listDueCards', () => {
    it('keeps learning, review and relearning that are due, and nothing else', async () => {
      const userId = await seedReviewLearner(db);
      const other = await seedReviewLearner(db);
      const sense = await seedReviewSense(db);
      const skillId = await seedReviewSkill(db, SEED_IDS.course);

      const learning = await seedReviewCard(db, {
        userId,
        wordSenseId: sense.senseId,
        state: 'learning',
        dueAt: at(-DAY),
        scheduledDays: 1,
      });
      const review = await seedReviewCard(db, {
        userId,
        skillId,
        state: 'review',
        dueAt: NOW,
        scheduledDays: 3,
        direction: 'production',
      });
      const relearning = await seedReviewCard(db, {
        userId,
        phoneme: '/p/',
        state: 'relearning',
        dueAt: at(-2 * DAY),
        scheduledDays: 1,
      });
      await seedReviewCard(db, {
        userId,
        collocation: 'look up',
        state: 'review',
        dueAt: at(-DAY),
        scheduledDays: 2,
        direction: 'listening',
      });
      await seedReviewCard(db, {
        userId,
        wordSenseId: (await seedReviewSense(db)).senseId,
        state: 'new',
        dueAt: at(-DAY),
      });
      await seedReviewCard(db, {
        userId,
        wordSenseId: (await seedReviewSense(db)).senseId,
        state: 'review',
        dueAt: at(-DAY),
        suspendedAt: NOW,
      });
      await seedReviewCard(db, {
        userId,
        wordSenseId: (await seedReviewSense(db)).senseId,
        state: 'suspended',
        dueAt: at(-DAY),
        suspendedAt: NOW,
      });
      await seedReviewCard(db, {
        userId,
        wordSenseId: (await seedReviewSense(db)).senseId,
        state: 'review',
        dueAt: at(DAY),
      });
      await seedReviewCard(db, {
        userId,
        wordSenseId: (await seedReviewSense(db)).senseId,
        state: 'review',
        dueAt: null,
      });
      const foreign = await seedReviewCard(db, {
        userId: other,
        wordSenseId: (await seedReviewSense(db)).senseId,
        state: 'review',
        dueAt: at(-DAY),
      });

      const rows = await listDueCards(db, userId, NOW);
      const ids = rows.map((r) => r.id);
      expect(ids).toEqual(expect.arrayContaining([learning, review, relearning]));
      expect(ids).not.toContain(foreign);
      expect(rows).toHaveLength(4);

      const skillRow = rows.find((r) => r.id === review);
      expect(skillRow?.skillSlug).toBe(`rq-${skillId}`);
      expect(skillRow?.skillId).toBe(skillId);
      expect(rows.find((r) => r.id === learning)?.skillSlug).toBeNull();
      expect(rows.find((r) => r.id === relearning)?.phoneme).toBe('/p/');
    });
  });

  describe('counts', () => {
    it('counts unsuspended new cards, and introductions inside a half-open window', async () => {
      const userId = await seedReviewLearner(db);
      const other = await seedReviewLearner(db);
      const start = '2026-11-17T11:00:00.000Z';
      const end = '2026-11-18T11:00:00.000Z';

      await seedReviewCard(db, {
        userId,
        wordSenseId: (await seedReviewSense(db)).senseId,
        state: 'new',
        introducedAt: start,
      });
      await seedReviewCard(db, {
        userId,
        wordSenseId: (await seedReviewSense(db)).senseId,
        state: 'new',
        // Before the window, and suspended: neither count.
        introducedAt: '2026-11-17T10:00:00.000Z',
        suspendedAt: NOW,
      });
      await seedReviewCard(db, {
        userId,
        wordSenseId: (await seedReviewSense(db)).senseId,
        state: 'review',
        dueAt: at(-DAY),
        introducedAt: end,
      });
      await seedReviewCard(db, {
        userId: other,
        wordSenseId: (await seedReviewSense(db)).senseId,
        state: 'new',
        introducedAt: start,
      });

      expect(await countNewCards(db, userId)).toBe(1);
      // `start` is inside, `end` is not, the other learner is not.
      expect(await countIntroducedBetween(db, userId, start, end)).toBe(1);
    });
  });

  describe('listReviewExercises', () => {
    it('returns live non-exam rows for the asked targets and nothing else', async () => {
      const sense = await seedReviewSense(db);
      const other = await seedReviewSense(db, { wordId: sense.wordId, ordinal: 2 });
      const skillId = await seedReviewSkill(db, SEED_IDS.course);
      const decoySkill = await seedReviewSkill(db, SEED_IDS.course);

      const live = await seedReviewExercise(db, {
        type: 'type_translate_en',
        senseId: sense.senseId,
      });
      await seedReviewExercise(db, {
        type: 'mcq_text',
        senseId: sense.senseId,
        status: 'draft',
      });
      await seedReviewExercise(db, {
        type: 'mcq_text',
        senseId: sense.senseId,
        status: 'archived',
      });
      await seedReviewExercise(db, {
        type: 'mcq_text',
        senseId: sense.senseId,
        isExamOnly: true,
      });
      await seedReviewExercise(db, { type: 'mcq_text', senseId: other.senseId });
      const skillExercise = await seedReviewExercise(db, {
        type: 'fill_blank',
        skillId,
      });
      await seedReviewExercise(db, { type: 'fill_blank', skillId: decoySkill });

      expect(await listReviewExercises(db, [], [])).toEqual([]);

      const forSense = await listReviewExercises(db, [sense.senseId], []);
      expect(forSense.map((r) => r.id)).toEqual([live]);

      const forSkill = await listReviewExercises(db, [], [skillId]);
      expect(forSkill.map((r) => r.id)).toEqual([skillExercise]);

      const both = await listReviewExercises(db, [sense.senseId], [skillId]);
      expect(both.map((r) => r.id).sort()).toEqual([live, skillExercise].sort());
    });
  });

  it('refuses a fixture card with no target', async () => {
    const userId = await seedReviewLearner(db);
    await expect(seedReviewCard(db, { userId })).rejects.toThrow(/exactly one target/);
  });
});
