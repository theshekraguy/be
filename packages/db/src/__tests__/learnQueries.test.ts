import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { SEED_IDS, seedLearner, seedMvp } from '../seed/mvp.js';
import { seedLiveLesson, setAccountCreatedAt } from '../seed/session.js';
import { findUserById } from '../queries/auth.js';
import {
  bumpSessionCounters,
  createLessonSession,
  ensureHeartsState,
  findLiveLesson,
  findOpenSession,
  findOrCreateCard,
  learnerCards,
  learnerReviews,
  listExercisesByIds,
  listLessonExercises,
  listSessionRatings,
  recordReview,
  saveHeartsState,
} from '../queries/learn.js';

/**
 * These run against a REAL Postgres and skip loudly without one.
 *
 * Mocking Drizzle here would test the mock. What is worth asserting is what only a
 * database can answer: that `srs_card_target_exactly_one` is satisfied, that the
 * append-only trigger permits the insert, that `matured_at` survives a later review,
 * and that a second `findOrCreateCard` returns the same row rather than a duplicate.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;

if (DATABASE_URL === undefined) {
  console.warn('learnQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

const ISO = (ms = Date.now()): string => new Date(ms).toISOString();

describeDb('learn queries', () => {
  let db: Database;
  let learner: string;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  afterAll(async () => {
    // No teardown: every delete that reaches a ledger row is rejected by the
    // append-only trigger. See DBQ5 in `06 §17`.
  });

  async function freshLearner(): Promise<string> {
    learner = await seedLearner(db, randomUUID());
    return learner;
  }

  describe('content', () => {
    it('finds the live lesson with its unit CEFR', async () => {
      const lesson = await findLiveLesson(db, SEED_IDS.lesson);
      expect(lesson?.id).toBe(SEED_IDS.lesson);
      expect(lesson?.cefr).toBe('A1');
      expect(lesson?.currentVersion).toBeGreaterThan(0);
      expect(lesson?.newItemRatio).toBeCloseTo(0.7, 5);
    });

    it('returns null for a lesson that does not exist', async () => {
      expect(await findLiveLesson(db, '01932000-0000-7000-8000-0000000000ff')).toBeNull();
    });

    it('lists the live, non-exam items in teaching order', async () => {
      const rows = await listLessonExercises(db, SEED_IDS.lesson);
      expect(rows).toHaveLength(2);
      // `02 §5.1` is a teaching sequence, not a shuffle — ordinal decides.
      expect(rows.map((r) => r.ordinal)).toEqual([1, 2]);
      expect(rows[0]?.type).toBe('mcq_text');
      expect(rows[0]?.irtDifficulty).toBeCloseTo(-1.2, 5);
      expect(rows[0]?.medianElapsedMs).toBe(4200);
      expect(rows[0]?.senseId).toBe(SEED_IDS.sense);
      // The answer key IS loaded here — this is the server side of the boundary.
      expect(rows[0]?.answerKey).toMatchObject({ correct: 'a' });
    });
  });

  describe('sessions', () => {
    it('creates one and finds it again for its owner only', async () => {
      const userId = await freshLearner();
      const session = await createLessonSession(db, {
        userId,
        lessonId: SEED_IDS.lesson,
        lessonVersion: 1,
        mode: 'normal',
        itemCount: 1,
        srsInjected: 0,
        startedAt: ISO(),
        clientTzOffsetMinutes: 360,
      });

      expect(await findOpenSession(db, session.id, userId)).not.toBeNull();
      // Another learner gets null rather than a row they could then act on.
      const other = await seedLearner(db, randomUUID());
      expect(await findOpenSession(db, session.id, other)).toBeNull();
      // Omitted `itemIds` stays null: a session from before 0009.
      expect((await findOpenSession(db, session.id, userId))?.itemIds).toBeNull();
    });

    it('only ever increases its counters', async () => {
      const userId = await freshLearner();
      const session = await createLessonSession(db, {
        userId,
        lessonId: SEED_IDS.lesson,
        lessonVersion: 1,
        mode: 'practice',
        itemCount: 3,
        srsInjected: 0,
        startedAt: ISO(),
        clientTzOffsetMinutes: 360,
      });
      await bumpSessionCounters(db, session.id, { correct: 1, heartsLost: 0 });
      await bumpSessionCounters(db, session.id, { correct: 1, heartsLost: 1 });
      const after = await findOpenSession(db, session.id, userId);
      expect(after?.correctCount).toBe(2);
      expect(after?.heartsLost).toBe(1);
    });
  });

  describe('cards and reviews', () => {
    it('creates a card on first sight and returns the same one after', async () => {
      const userId = await freshLearner();
      const target = {
        userId,
        targetType: 'word_sense',
        wordSenseId: SEED_IDS.sense,
        skillId: null,
        direction: 'recognition',
      } as const;

      const first = await findOrCreateCard(db, target, ISO());
      const second = await findOrCreateCard(db, target, ISO());
      expect(second.id).toBe(first.id);
      expect(await learnerCards(db, userId)).toHaveLength(1);
      expect(first.state).toBe('new');
    });

    it('treats a different direction as a different card (07 §2.3)', async () => {
      const userId = await freshLearner();
      const base = {
        userId,
        targetType: 'word_sense',
        wordSenseId: SEED_IDS.sense,
        skillId: null,
      } as const;
      await findOrCreateCard(db, { ...base, direction: 'recognition' }, ISO());
      // `06 §7.1` allows recognition | production | listening | speaking.
      await findOrCreateCard(db, { ...base, direction: 'production' }, ISO());
      expect(await learnerCards(db, userId)).toHaveLength(2);
    });

    it('appends the review and derives the card in one transaction', async () => {
      const userId = await freshLearner();
      const session = await createLessonSession(db, {
        userId,
        lessonId: SEED_IDS.lesson,
        lessonVersion: 1,
        mode: 'normal',
        itemCount: 1,
        srsInjected: 0,
        startedAt: ISO(),
        clientTzOffsetMinutes: 360,
      });
      const card = await findOrCreateCard(
        db,
        {
          userId,
          targetType: 'word_sense',
          wordSenseId: SEED_IDS.sense,
          skillId: null,
          direction: 'recognition',
        },
        ISO(),
      );

      const reviewedAt = ISO();
      await recordReview(
        db,
        {
          cardId: card.id,
          userId,
          rating: 3,
          stateBefore: 'new',
          stabilityBefore: null,
          difficultyBefore: null,
          stabilityAfter: 2.3,
          difficultyAfter: 5.1,
          elapsedDays: 0,
          scheduledDays: 1,
          dueAfter: ISO(Date.now() + 86_400_000),
          elapsedMs: 2400,
          exerciseId: SEED_IDS.exercise,
          sessionId: session.id,
          reviewedAt,
          idempotencyKey: null,
        },
        {
          state: 'review',
          stability: 2.3,
          difficulty: 5.1,
          dueAt: ISO(Date.now() + 86_400_000),
          lastReviewAt: reviewedAt,
          reps: 1,
          lapses: 0,
          elapsedDays: 0,
          scheduledDays: 1,
          learningSteps: 2,
          maturedNow: false,
        },
      );

      const reviews = await learnerReviews(db, userId);
      const cards = await learnerCards(db, userId);
      expect(reviews).toHaveLength(1);
      expect(reviews[0]?.cardId).toBe(card.id);
      expect(reviews[0]?.stateBefore).toBe('new');
      expect(cards[0]?.state).toBe('review');
      expect(cards[0]?.reps).toBe(1);
      // DBQ4: the FSRS-6 step index is persisted, not dropped on the way to the row.
      expect(cards[0]?.learningSteps).toBe(2);
    });

    it('keeps the first matured_at when a later review matures again (I4)', async () => {
      // Nothing a learner earned may be moved or lost. `COALESCE` is what holds the
      // original maturity date if the card relapses and matures a second time.
      const userId = await freshLearner();
      const session = await createLessonSession(db, {
        userId,
        lessonId: SEED_IDS.lesson,
        lessonVersion: 1,
        mode: 'normal',
        itemCount: 1,
        srsInjected: 0,
        startedAt: ISO(),
        clientTzOffsetMinutes: 360,
      });
      const card = await findOrCreateCard(
        db,
        {
          userId,
          targetType: 'word_sense',
          wordSenseId: SEED_IDS.sense,
          skillId: null,
          direction: 'recognition',
        },
        ISO(),
      );

      const write = async (at: string, maturedNow: boolean): Promise<void> => {
        await recordReview(
          db,
          {
            cardId: card.id,
            userId,
            rating: 3,
            stateBefore: 'review',
            stabilityBefore: 2,
            difficultyBefore: 5,
            stabilityAfter: 30,
            difficultyAfter: 5,
            elapsedDays: 1,
            scheduledDays: 30,
            dueAfter: ISO(Date.now() + 30 * 86_400_000),
            elapsedMs: 1000,
            exerciseId: SEED_IDS.exercise,
            sessionId: session.id,
            reviewedAt: at,
            idempotencyKey: null,
          },
          {
            state: 'review',
            stability: 30,
            difficulty: 5,
            dueAt: ISO(Date.now() + 30 * 86_400_000),
            lastReviewAt: at,
            reps: 1,
            lapses: 0,
            elapsedDays: 1,
            scheduledDays: 30,
            learningSteps: 2,
            maturedNow,
          },
        );
      };

      const firstMaturity = ISO(Date.now() - 86_400_000);
      await write(firstMaturity, true);
      await write(ISO(), true);

      const cards = await learnerCards(db, userId);
      expect(cards[0]?.maturedAt).not.toBeNull();
      expect(new Date(cards[0]?.maturedAt as string).getTime()).toBeCloseTo(
        new Date(firstMaturity).getTime(),
        -3,
      );
      expect(await learnerReviews(db, userId)).toHaveLength(2);
    });

    it('stores the queue and reads its ratings back in order', async () => {
      const userId = await freshLearner();
      const queue = [SEED_IDS.exercise, SEED_IDS.unsupportedExercise];
      const session = await createLessonSession(db, {
        userId,
        lessonId: SEED_IDS.lesson,
        lessonVersion: 1,
        mode: 'normal',
        itemCount: 2,
        srsInjected: 0,
        itemIds: queue,
        startedAt: ISO(),
        clientTzOffsetMinutes: 360,
      });
      expect(session.itemIds).toEqual(queue);
      expect((await findOpenSession(db, session.id, userId))?.itemIds).toEqual(queue);

      const card = await findOrCreateCard(
        db,
        {
          userId,
          targetType: 'word_sense',
          wordSenseId: SEED_IDS.sense,
          skillId: null,
          direction: 'recognition',
        },
        ISO(),
      );
      const write = async (reviewedAt: string, rating: number): Promise<void> => {
        await recordReview(
          db,
          {
            cardId: card.id,
            userId,
            rating,
            stateBefore: 'new',
            stabilityBefore: null,
            difficultyBefore: null,
            stabilityAfter: 1,
            difficultyAfter: 5,
            elapsedDays: 0,
            scheduledDays: 1,
            dueAfter: ISO(Date.now() + 86_400_000),
            elapsedMs: 1000,
            exerciseId: SEED_IDS.exercise,
            sessionId: session.id,
            reviewedAt,
            idempotencyKey: randomUUID(),
          },
          {
            state: 'learning',
            stability: 1,
            difficulty: 5,
            dueAt: ISO(Date.now() + 86_400_000),
            lastReviewAt: reviewedAt,
            reps: 1,
            lapses: 0,
            elapsedDays: 0,
            scheduledDays: 1,
            learningSteps: 0,
            maturedNow: false,
          },
        );
      };
      await write(ISO(Date.now() - 5_000), 1);
      await write(ISO(), 3);
      const ratings = await listSessionRatings(db, userId, session.id);
      expect(ratings.map((row) => row.rating)).toEqual([1, 3]);
    });
  });

  describe('exercises by id and hearts', () => {
    it('loads the asked-for exercises and nothing for an empty list', async () => {
      expect(await listExercisesByIds(db, [])).toEqual([]);
      const rows = await listExercisesByIds(db, [SEED_IDS.exercise]);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.id).toBe(SEED_IDS.exercise);
      expect(rows[0]?.answerKey).toMatchObject({ correct: 'a' });
    });

    it('creates hearts at 5 and does not refill them on a second read', async () => {
      const userId = await freshLearner();
      const first = await ensureHeartsState(db, userId, ISO(Date.now() - 60_000));
      expect(first.hearts).toBe(5);
      await saveHeartsState(db, userId, {
        hearts: 2,
        lastRefillAt: ISO(),
        unlimitedUntil: null,
      });
      const again = await ensureHeartsState(db, userId, ISO());
      expect(again.hearts).toBe(2);
    });

    it('ages an account only through the helper', async () => {
      const userId = await freshLearner();
      const createdAt = '2026-01-01T00:00:00.000Z';
      await setAccountCreatedAt(db, userId, createdAt);
      const stored = (await findUserById(db, userId))?.createdAt;
      expect(stored).toBeDefined();
      expect(Date.parse(stored ?? '')).toBe(Date.parse(createdAt));
    });

    it('seeds a lesson whose items are the live exercises, in order', async () => {
      const { lessonId, exerciseIds } = await seedLiveLesson(db, {
        unitId: SEED_IDS.unit,
        exerciseCount: 3,
        newItemRatio: 0.5,
      });
      const lesson = await findLiveLesson(db, lessonId);
      expect(lesson?.newItemRatio).toBeCloseTo(0.5, 5);
      const rows = await listLessonExercises(db, lessonId);
      expect(rows.map((row) => row.id)).toEqual([...exerciseIds]);
      expect(rows.map((row) => row.ordinal)).toEqual([1, 2, 3]);
    });
  });

  describe('the append-only ledgers', () => {
    it('rejects an UPDATE to srs_reviews (0002, CLAUDE.md §5)', async () => {
      const userId = await freshLearner();
      const session = await createLessonSession(db, {
        userId,
        lessonId: SEED_IDS.lesson,
        lessonVersion: 1,
        mode: 'normal',
        itemCount: 1,
        srsInjected: 0,
        startedAt: ISO(),
        clientTzOffsetMinutes: 360,
      });
      const card = await findOrCreateCard(
        db,
        {
          userId,
          targetType: 'word_sense',
          wordSenseId: SEED_IDS.sense,
          skillId: null,
          direction: 'recognition',
        },
        ISO(),
      );
      await recordReview(
        db,
        {
          cardId: card.id,
          userId,
          rating: 1,
          stateBefore: 'new',
          stabilityBefore: null,
          difficultyBefore: null,
          stabilityAfter: 1,
          difficultyAfter: 7,
          elapsedDays: 0,
          scheduledDays: 0,
          dueAfter: ISO(),
          elapsedMs: 5000,
          exerciseId: SEED_IDS.exercise,
          sessionId: session.id,
          reviewedAt: ISO(),
          idempotencyKey: null,
        },
        {
          state: 'learning',
          stability: 1,
          difficulty: 7,
          dueAt: ISO(),
          lastReviewAt: ISO(),
          reps: 1,
          lapses: 1,
          elapsedDays: 0,
          scheduledDays: 0,
          learningSteps: 1,
          maturedNow: false,
        },
      );

      // The message is on the CAUSE: Drizzle wraps the driver error, and asserting
      // the wrapper's text would pass for any failed query at all.
      const update = db.execute(`UPDATE srs_reviews SET rating = 4 WHERE user_id = '${userId}'`);
      await expect(update).rejects.toThrow();
      await update.catch((err: unknown) => {
        const cause = (err as { cause?: { message?: string } }).cause;
        expect(cause?.message, 'the append-only trigger did not fire').toMatch(/append-only/i);
      });
    });
  });
});
