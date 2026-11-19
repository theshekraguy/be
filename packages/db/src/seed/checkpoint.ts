/**
 * Test fixture for the unit checkpoint (GQ25). Adds, to an existing unit, three
 * teaching lessons and a checkpoint lesson over their words:
 *
 *   teachA teaches words 0 and 1 · teachB teaches word 2 · teachC teaches word 3
 *   checkpoint: one live `mcq_text` item per word, answered right by option `a`
 *
 * so a test can miss chosen items and check which lessons the repair set offers.
 */
import { randomUUID } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import type { Database } from '../client.js';
import { exercises, lessonWords, lessons } from '../schema/curriculum.js';
import { seedReviewSense } from './review.js';

export interface CheckpointFixture {
  readonly checkpointId: string;
  /** One item per word, in authoring order. */
  readonly itemIds: readonly string[];
  readonly teachA: string;
  readonly teachB: string;
  readonly teachC: string;
}

export async function seedCheckpointUnit(
  db: Database,
  opts: { readonly unitId: string },
): Promise<CheckpointFixture> {
  const words: { wordId: string; senseId: string }[] = [];
  for (let i = 0; i < 4; i++) words.push(await seedReviewSense(db));

  // Other test files add lessons to the same unit in parallel, so "the next ordinal" can
  // be taken between the read and the insert. Re-read and retry on that collision.
  const lesson = async (kind: 'lesson' | 'checkpoint'): Promise<string> => {
    const id = randomUUID();
    for (let tries = 0; ; tries += 1) {
      const [top] = await db
        .select({ ordinal: lessons.ordinal })
        .from(lessons)
        .where(eq(lessons.unitId, opts.unitId))
        .orderBy(desc(lessons.ordinal))
        .limit(1);
      const ordinal = (top?.ordinal ?? 0) + 1;
      const inserted = await db
        .insert(lessons)
        .values({ id, unitId: opts.unitId, slug: `cp-${id}`, ordinal, kind, status: 'live' })
        .onConflictDoNothing()
        .returning({ id: lessons.id });
      if (inserted.length === 1) return id;
      if (tries >= 10) throw new Error('could not place a fixture lesson in the unit');
    }
  };
  const teach = async (lessonId: string, wordIdx: readonly number[]): Promise<void> => {
    for (const i of wordIdx) {
      const w = words[i];
      if (w === undefined) continue;
      await db
        .insert(lessonWords)
        .values({ lessonId, wordId: w.wordId, senseId: w.senseId, role: 'teaches' });
    }
  };

  const teachA = await lesson('lesson');
  await teach(teachA, [0, 1]);
  const teachB = await lesson('lesson');
  await teach(teachB, [2]);
  const teachC = await lesson('lesson');
  await teach(teachC, [3]);

  const checkpointId = await lesson('checkpoint');
  const itemIds: string[] = [];
  for (const [i, w] of words.entries()) {
    const id = randomUUID();
    itemIds.push(id);
    await db.insert(exercises).values({
      id,
      lessonId: checkpointId,
      type: 'mcq_text',
      ordinal: i + 1,
      payload: {
        skillKey: 'vocabulary',
        prompt: { bn: `প্রশ্ন ${i + 1}`, en: `Question ${i + 1}` },
        options: [
          { id: 'a', text: 'right' },
          { id: 'b', text: 'wrong' },
          { id: 'c', text: 'also wrong' },
        ],
      },
      answerKey: { exerciseId: id, type: 'mcq_text', correct: 'a', alternates: [] },
      wordId: w.wordId,
      senseId: w.senseId,
      status: 'live',
    });
  }
  return { checkpointId, itemIds, teachA, teachB, teachC };
}
