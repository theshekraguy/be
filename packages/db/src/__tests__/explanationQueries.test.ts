import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import {
  countSessionWrongs,
  listServableSkillExplanations,
  loadLiveExplanation,
} from '../queries/explanations.js';
import { createLessonSession, findOrCreateCard, recordReview } from '../queries/learn.js';
import { SEED_IDS, seedLearner, seedMvp } from '../seed/mvp.js';
import { seedSkillExplanation } from '../seed/explanations.js';
import { seedLiveLesson } from '../seed/session.js';

/** Explanation reads against a REAL Postgres; skips loudly without one. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('explanationQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

const ISO = (): string => new Date().toISOString();

describeDb('skill explanations', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  it('serves a live explanation only when both rule locales are live', async () => {
    const { lessonId, exerciseIds } = await seedLiveLesson(db, {
      unitId: SEED_IDS.unit,
      exerciseCount: 1,
    });
    const first = exerciseIds[0];
    if (first === undefined) throw new Error('fixture lesson has no exercise');

    const live = await seedSkillExplanation(db, {
      courseId: SEED_IDS.course,
      tier: 1,
      exerciseIds: [first],
    });
    const simpler = await seedSkillExplanation(db, {
      courseId: SEED_IDS.course,
      skillId: live.skillId,
      tier: 2,
      warning: null,
    });
    const draft = await seedSkillExplanation(db, {
      courseId: SEED_IDS.course,
      status: 'draft',
    });
    const banglaOnly = await seedSkillExplanation(db, {
      courseId: SEED_IDS.course,
      ruleLocales: ['bn-BD'],
    });

    const servable = await listServableSkillExplanations(db, live.skillId);
    expect(servable.map((row) => row.id).sort()).toEqual(
      [live.explanationId, simpler.explanationId].sort(),
    );
    expect(servable.find((row) => row.id === simpler.explanationId)?.tier).toBe(2);
    expect(await listServableSkillExplanations(db, draft.skillId)).toEqual([]);
    expect(await listServableSkillExplanations(db, banglaOnly.skillId)).toEqual([]);

    const loaded = await loadLiveExplanation(db, live.explanationId);
    expect(loaded?.skillId).toBe(live.skillId);
    expect(loaded?.tier).toBe(1);
    expect(loaded?.rule).toEqual({ bn: 'a/an দিয়ে একটা বোঝায়।', en: 'a/an means one.' });
    expect(loaded?.warning.bn).toBe('বাংলায় a/an বাদ পড়ে।');
    expect(loaded?.warning.en).toBe('Bangla drops a/an.');
    expect(await loadLiveExplanation(db, draft.explanationId)).toBeNull();
    expect(await loadLiveExplanation(db, randomUUID())).toBeNull();
    const half = await loadLiveExplanation(db, banglaOnly.explanationId);
    expect(half?.rule.bn).toBeDefined();
    expect(half?.rule.en).toBeUndefined();

    expect(lessonId).toBeDefined();
  });

  it('counts rating-1 reviews of this skill since the session started, and not an earlier session', async () => {
    const { exerciseIds } = await seedLiveLesson(db, {
      unitId: SEED_IDS.unit,
      exerciseCount: 3,
    });
    const [item, otherItem, otherSkillItem] = exerciseIds;
    if (item === undefined || otherItem === undefined || otherSkillItem === undefined) {
      throw new Error('fixture lesson is short an exercise');
    }
    const skill = await seedSkillExplanation(db, {
      courseId: SEED_IDS.course,
      exerciseIds: [item, otherItem],
    });
    await seedSkillExplanation(db, {
      courseId: SEED_IDS.course,
      exerciseIds: [otherSkillItem],
    });

    const userId = await seedLearner(db, randomUUID());
    const session = await createLessonSession(db, {
      userId,
      lessonId: SEED_IDS.lesson,
      lessonVersion: 1,
      mode: 'normal',
      itemCount: 3,
      srsInjected: 0,
      startedAt: ISO(),
      clientTzOffsetMinutes: 360,
    });
    const elsewhere = await createLessonSession(db, {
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

    const write = async (exerciseId: string, sessionId: string, rating: number): Promise<void> => {
      const reviewedAt = ISO();
      await recordReview(
        db,
        {
          cardId: card.id,
          userId,
          rating,
          stateBefore: 'learning',
          stabilityBefore: 1,
          difficultyBefore: 5,
          stabilityAfter: 1,
          difficultyAfter: 5,
          elapsedDays: 0,
          scheduledDays: 0,
          dueAfter: reviewedAt,
          elapsedMs: 1000,
          exerciseId,
          sessionId,
          reviewedAt,
          idempotencyKey: null,
        },
        {
          state: 'learning',
          stability: 1,
          difficulty: 5,
          dueAt: reviewedAt,
          lastReviewAt: reviewedAt,
          reps: 1,
          lapses: rating === 1 ? 1 : 0,
          elapsedDays: 0,
          scheduledDays: 0,
          learningSteps: 0,
          maturedNow: false,
        },
      );
    };

    await write(item, session.id, 1);
    await write(item, session.id, 3);
    await write(otherItem, session.id, 1);
    await write(otherSkillItem, session.id, 1);
    await write(item, elsewhere.id, 1);

    const earlier = await createLessonSession(db, {
      userId,
      lessonId: SEED_IDS.lesson,
      lessonVersion: 1,
      mode: 'normal',
      itemCount: 1,
      srsInjected: 0,
      startedAt: '2026-01-01T00:00:00.000Z',
      clientTzOffsetMinutes: 360,
    });
    await recordReview(
      db,
      {
        cardId: card.id,
        userId,
        rating: 1,
        stateBefore: 'learning',
        stabilityBefore: 1,
        difficultyBefore: 5,
        stabilityAfter: 1,
        difficultyAfter: 5,
        elapsedDays: 0,
        scheduledDays: 0,
        dueAfter: '2026-01-01T00:01:00.000Z',
        elapsedMs: 1000,
        exerciseId: item,
        sessionId: earlier.id,
        reviewedAt: '2026-01-01T00:01:00.000Z',
        idempotencyKey: null,
      },
      {
        state: 'learning',
        stability: 1,
        difficulty: 5,
        dueAt: '2026-01-01T00:01:00.000Z',
        lastReviewAt: '2026-01-01T00:01:00.000Z',
        reps: 1,
        lapses: 1,
        elapsedDays: 0,
        scheduledDays: 0,
        learningSteps: 0,
        maturedNow: false,
      },
    );

    expect(
      await countSessionWrongs(db, {
        userId,
        sessionId: session.id,
        startedAt: session.startedAt,
        exerciseId: item,
        skillId: skill.skillId,
      }),
    ).toEqual({ wrongOnItem: 1, wrongOnSkill: 2 });
  });
});
