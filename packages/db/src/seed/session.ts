/**
 * Fixtures for lesson-session tests.
 *
 * Not learner content. The same rule as `seed/mvp.ts`: nothing here deletes, because
 * a delete that reaches a ledger is rejected by the append-only trigger.
 */
import { randomUUID } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import type { Database } from '../client.js';
import { exercises, lessonVersions, lessons } from '../schema/curriculum.js';
import { streaks, treeWordJournal, trees } from '../schema/gamification.js';
import { userProfiles, users } from '../schema/identity.js';
import { lessonProgress } from '../schema/learning.js';
import { translations } from '../schema/translations.js';
import { seedReviewSense } from './review.js';
import { CONTENT_LOCALE } from '../contentLocale.js';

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
  const lessonId = randomUUID();
  // Parallel test files take "the next ordinal" too: re-read and retry on a collision.
  for (let tries = 0; ; tries += 1) {
    const [top] = await db
      .select({ ordinal: lessons.ordinal })
      .from(lessons)
      .where(eq(lessons.unitId, opts.unitId))
      .orderBy(desc(lessons.ordinal))
      .limit(1);
    const inserted = await db
      .insert(lessons)
      .values({
        id: lessonId,
        unitId: opts.unitId,
        slug: `q-${lessonId}`,
        ordinal: (top?.ordinal ?? 0) + 1,
        status: 'live',
        ...(opts.newItemRatio !== undefined ? { newItemRatio: opts.newItemRatio } : {}),
      })
      .onConflictDoNothing()
      .returning({ id: lessons.id });
    if (inserted.length === 1) break;
    if (tries >= 10) throw new Error('could not place a fixture lesson in the unit');
  }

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

/**
 * Strips the SRS card target from an exercise (EXT-1). Used to plant the bad rows
 * the publish gate and answer guard must refuse — not a learner mutation.
 */
export async function clearExerciseCardTarget(db: Database, exerciseId: string): Promise<void> {
  await db
    .update(exercises)
    .set({ senseId: null, skillId: null, wordId: null })
    .where(eq(exercises.id, exerciseId));
}

/**
 * Writes the quality-telemetry columns the nightly job would (`09 §5.2`). Tests set
 * them directly so the dashboard read can be exercised without that job. Not a
 * learner mutation: nothing here is a ledger.
 */
export async function setExerciseTelemetry(
  db: Database,
  exerciseId: string,
  stats: {
    readonly attemptsCount: number;
    readonly correctRate: number | null;
    readonly irtDiscrimination: number | null;
    readonly medianElapsedMs?: number | null;
    readonly status?: 'draft' | 'in_review' | 'live' | 'archived';
  },
): Promise<void> {
  await db
    .update(exercises)
    .set({
      attemptsCount: stats.attemptsCount,
      correctRate: stats.correctRate,
      irtDiscrimination: stats.irtDiscrimination,
      medianElapsedMs: stats.medianElapsedMs ?? null,
      ...(stats.status === undefined ? {} : { status: stats.status }),
    })
    .where(eq(exercises.id, exerciseId));
}

/**
 * A live lesson with one item of each type the server grades (T-027): `mcq_text`,
 * `mcq_audio`, `match_pairs`, `tap_build`, `fill_blank` (with chips). Returns the
 * exercise id per type so a test can answer each one.
 */
export async function seedTypedLesson(
  db: Database,
  opts: { readonly unitId: string },
): Promise<{ lessonId: string; ids: Readonly<Record<string, string>> }> {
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
    slug: `typed-${lessonId}`,
    ordinal: (top?.ordinal ?? 0) + 1,
    status: 'live',
    newItemRatio: 1,
  });
  const { wordId, senseId } = await seedReviewSense(db);
  const prompt = { skillKey: 'vocabulary', prompt: { bn: 'উত্তর দাও', en: 'Answer' } };
  const items: { type: string; payload: Record<string, unknown>; key: Record<string, unknown> }[] =
    [
      { type: 'mcq_text', payload: MCQ_PAYLOAD, key: { correct: 'a' } },
      {
        type: 'mcq_audio',
        payload: {
          ...MCQ_PAYLOAD,
          audio: { assetId: randomUUID(), url: 'https://cdn.example.test/a.m4a' },
        },
        key: { correct: 'b' },
      },
      {
        type: 'match_pairs',
        payload: {
          ...prompt,
          left: [
            { id: 'l1', text: 'fish' },
            { id: 'l2', text: 'rice' },
            { id: 'l3', text: 'water' },
          ],
          right: [
            { id: 'r1', textBn: 'মাছ' },
            { id: 'r2', textBn: 'ভাত' },
            { id: 'r3', textBn: 'পানি' },
          ],
        },
        key: { correct: [], pairs: { l1: 'r1', l2: 'r2', l3: 'r3' } },
      },
      {
        type: 'tap_build',
        payload: {
          ...prompt,
          tiles: [
            { id: 't1', text: 'I' },
            { id: 't2', text: 'eat' },
            { id: 't3', text: 'rice' },
            { id: 't4', text: 'fish' },
          ],
        },
        key: { correct: ['t1', 't2', 't3'] },
      },
      {
        type: 'fill_blank',
        payload: {
          ...prompt,
          template: 'I ___ to school yesterday.',
          chips: [
            { id: 'c1', text: 'went' },
            { id: 'c2', text: 'go' },
          ],
        },
        key: { correct: 'went' },
      },
    ];
  const ids: Record<string, string> = {};
  for (const [i, it] of items.entries()) {
    const id = randomUUID();
    ids[it.type] = id;
    await db.insert(exercises).values({
      id,
      lessonId,
      type: it.type,
      ordinal: i + 1,
      payload: it.payload,
      answerKey: { exerciseId: id, type: it.type, alternates: [], ...it.key },
      wordId,
      senseId,
      status: 'live',
    });
  }
  return { lessonId, ids };
}

/**
 * A tree with `count` words in its journal, matured one minute apart — for journal
 * pagination tests. Plants the learner's first tree if they have none.
 */
export async function seedJournal(
  db: Database,
  userId: string,
  count: number,
): Promise<{ treeId: string; wordIds: readonly string[] }> {
  const [existing] = await db
    .select({ id: trees.id })
    .from(trees)
    .where(eq(trees.userId, userId))
    .limit(1);
  const treeId =
    existing?.id ??
    (
      await db
        .insert(trees)
        .values({ userId, species: 'hijol', ordinal: 1 })
        .returning({ id: trees.id })
    )[0]?.id;
  if (treeId === undefined) throw new Error('tree insert returned no row');
  const wordIds: string[] = [];
  for (let i = 0; i < count; i++) {
    const { wordId, senseId } = await seedReviewSense(db);
    wordIds.push(wordId);
    await db.insert(treeWordJournal).values({
      treeId,
      wordId,
      senseId,
      maturedAt: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString(),
    });
  }
  return { treeId, wordIds };
}

/** Sets a learner's streak row directly — for streak display tests (P55). */
export async function seedStreak(
  db: Database,
  userId: string,
  s: {
    readonly currentLength: number;
    readonly longestLength: number;
    readonly lastActiveDate: string;
    readonly freezesHeld?: number;
  },
): Promise<void> {
  const values = {
    currentLength: s.currentLength,
    longestLength: s.longestLength,
    lastActiveDate: s.lastActiveDate,
    freezesHeld: s.freezesHeld ?? 0,
  };
  await db
    .insert(streaks)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: streaks.userId, set: values });
}

/** Sets a learner's band and sub-level directly — for rank display tests (AQ17). */
export async function seedLevel(
  db: Database,
  userId: string,
  l: { readonly band: 'beginner' | 'medium' | 'advanced'; readonly subLevel: number },
): Promise<void> {
  await db
    .update(userProfiles)
    .set({ band: l.band, subLevel: l.subLevel })
    .where(eq(userProfiles.userId, userId));
}

/** Marks a lesson finished once for a learner — for path tests. */
export async function seedLessonCompleted(
  db: Database,
  userId: string,
  lessonId: string,
): Promise<void> {
  await db
    .insert(lessonProgress)
    .values({ userId, lessonId, state: 'complete', timesCompleted: 1 })
    .onConflictDoUpdate({
      target: [lessonProgress.userId, lessonProgress.lessonId],
      set: { state: 'complete', timesCompleted: 1 },
    });
}

/** A bn + en `title` for a unit or lesson — for path tests. */
export async function seedTitle(
  db: Database,
  entityType: 'unit' | 'lesson',
  entityId: string,
  title: { readonly bn: string; readonly en: string },
): Promise<void> {
  for (const key of ['bn', 'en'] as const) {
    const locale = CONTENT_LOCALE[key];
    await db
      .insert(translations)
      .values({ entityType, entityId, locale, field: 'title', value: title[key] })
      .onConflictDoUpdate({
        target: [
          translations.entityType,
          translations.entityId,
          translations.locale,
          translations.field,
        ],
        set: { value: title[key] },
      });
  }
}

/**
 * Moves a published lesson version's `published_at` into the past — for tests of an
 * offline lesson played from an older pack (AQ30, P131 (2)). Fixtures only.
 */
export async function backdateLessonVersion(
  db: Database,
  lessonVersionId: string,
  publishedAt: string,
): Promise<void> {
  await db
    .update(lessonVersions)
    .set({ publishedAt })
    .where(eq(lessonVersions.id, lessonVersionId));
}
