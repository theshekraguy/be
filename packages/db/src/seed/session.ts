/**
 * Fixtures for lesson-session tests.
 *
 * Not learner content. The same rule as `seed/mvp.ts`: nothing here deletes, because
 * a delete that reaches a ledger is rejected by the append-only trigger.
 */
import { randomUUID } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import type { Database } from '../client.js';
import { exercises, lessons } from '../schema/curriculum.js';
import { users } from '../schema/identity.js';
import { seedReviewSense } from './review.js';

const MCQ_PAYLOAD = {
  skillKey: 'vocabulary',
  prompt: { bn: 'কোনটি?', en: 'Which one?' },
  options: [
    { id: 'a', text: 'Hilsa' },
    { id: 'b', text: 'Prawn' },
    { id: 'c', text: 'Carp' },
  ],
} as const;

/**
 * A live lesson with `exerciseCount` gradeable `mcq_text` items, in ordinal order.
 *
 * The ordinal is one past the unit's current highest, so two tests inserting into
 * the same unit do not collide on `units` `(unit_id, ordinal)`.
 */
export async function seedLiveLesson(
  db: Database,
  opts: { readonly unitId: string; readonly exerciseCount: number; readonly newItemRatio?: number },
): Promise<{ lessonId: string; exerciseIds: readonly string[] }> {
  const [top] = await db
    .select({ ordinal: lessons.ordinal })
    .from(lessons)
    .where(eq(lessons.unitId, opts.unitId))
    .orderBy(desc(lessons.ordinal))
    .limit(1);
  const lessonId = randomUUID();
  await db.insert(lessons).values({
    id: lessonId,
    unitId: opts.unitId,
    slug: `q-${lessonId}`,
    ordinal: (top?.ordinal ?? 0) + 1,
    status: 'live',
    ...(opts.newItemRatio !== undefined ? { newItemRatio: opts.newItemRatio } : {}),
  });

  const { wordId, senseId } = await seedReviewSense(db);
  const exerciseIds: string[] = [];
  for (let i = 0; i < opts.exerciseCount; i++) {
    const id = randomUUID();
    exerciseIds.push(id);
    await db.insert(exercises).values({
      id,
      lessonId,
      type: 'mcq_text',
      ordinal: i + 1,
      payload: MCQ_PAYLOAD,
      answerKey: { exerciseId: id, type: 'mcq_text', correct: 'a', alternates: [] },
      wordId,
      senseId,
      status: 'live',
      irtDifficulty: null,
      irtDiscrimination: null,
      medianElapsedMs: null,
    });
  }
  return { lessonId, exerciseIds };
}

/**
 * Moves `users.created_at`. Tests age an account through this so the API suite
 * writes no SQL of its own (CLAUDE.md §3.3).
 */
export async function setAccountCreatedAt(
  db: Database,
  userId: string,
  createdAt: string,
): Promise<void> {
  await db.update(users).set({ createdAt }).where(eq(users.id, userId));
}
