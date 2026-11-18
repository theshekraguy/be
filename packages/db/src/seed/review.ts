/**
 * Fixtures for the review-queue tests.
 *
 * Not learner content. `I6` requires a human to approve every item a learner sees,
 * and `I5` governs where real content may come from. These rows exist so a test can
 * put a card into a known state. The same constraint as `seed/mvp.ts`: the ledgers
 * are append-only, so nothing here deletes.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Database } from '../client.js';
import {
  courses,
  exercises,
  lessonWords,
  lessons,
  skills,
  units,
  wordSenses,
  words,
} from '../schema/curriculum.js';
import { userProfiles, users } from '../schema/identity.js';
import { srsCards } from '../schema/learning.js';

export async function seedReviewLearner(
  db: Database,
  opts: { readonly timezone?: string; readonly dailyGoalXp?: number } = {},
): Promise<string> {
  const id = randomUUID();
  await db.insert(users).values({
    id,
    username: `rq-${id}`,
    email: `rq-${id}@boro-eilish.test`,
    status: 'active',
    timezone: opts.timezone ?? 'Asia/Dhaka',
  });
  await db.insert(userProfiles).values({
    userId: id,
    displayName: 'টেস্ট',
    dailyGoalXp: opts.dailyGoalXp ?? 50,
  });
  return id;
}

/** Updates the zone, the goal, or both. A missing key is left as it is. */
export async function setLearnerReviewContext(
  db: Database,
  userId: string,
  patch: { readonly timezone?: string; readonly dailyGoalXp?: number },
): Promise<void> {
  if (patch.timezone !== undefined) {
    await db.update(users).set({ timezone: patch.timezone }).where(eq(users.id, userId));
  }
  if (patch.dailyGoalXp !== undefined) {
    await db
      .update(userProfiles)
      .set({ dailyGoalXp: patch.dailyGoalXp })
      .where(eq(userProfiles.userId, userId));
  }
}

export async function seedReviewSense(
  db: Database,
  opts: { readonly wordId?: string; readonly ordinal?: number } = {},
): Promise<{ wordId: string; senseId: string }> {
  let wordId = opts.wordId;
  if (wordId === undefined) {
    wordId = randomUUID();
    await db.insert(words).values({
      id: wordId,
      lemma: `rq-${wordId}`,
      pos: ['noun'],
      status: 'live',
    });
  }
  const senseId = randomUUID();
  await db.insert(wordSenses).values({
    id: senseId,
    wordId,
    ordinal: opts.ordinal ?? 1,
    pos: 'noun',
    defSimpleEn: 'A fixture sense for the review queue.',
    status: 'live',
  });
  return { wordId, senseId };
}

export async function seedReviewSkill(db: Database, courseId: string): Promise<string> {
  const id = randomUUID();
  await db.insert(skills).values({
    id,
    courseId,
    slug: `rq-${id}`,
    skillGroup: 'grammar',
    band: 'beginner',
    cefr: 'A1',
    status: 'live',
    // The Drizzle default pulled for this column is `['']`, which is not a uuid.
    // The migration's default is `'{}'`. Set it explicitly.
    prerequisites: [],
  });
  return id;
}

export interface ReviewExerciseSeed {
  readonly id?: string;
  readonly type: string;
  readonly senseId?: string | null;
  readonly skillId?: string | null;
  readonly status?: 'draft' | 'in_review' | 'live' | 'archived';
  readonly isExamOnly?: boolean;
  readonly payload?: unknown;
  readonly answerKey?: unknown;
  readonly irtDifficulty?: number | null;
  readonly irtDiscrimination?: number | null;
  readonly medianElapsedMs?: number | null;
}

export async function seedReviewExercise(db: Database, ex: ReviewExerciseSeed): Promise<string> {
  const id = ex.id ?? randomUUID();
  await db.insert(exercises).values({
    id,
    type: ex.type,
    payload: ex.payload ?? {},
    answerKey: ex.answerKey ?? { correct: 'x' },
    senseId: ex.senseId ?? null,
    skillId: ex.skillId ?? null,
    status: ex.status ?? 'live',
    isExamOnly: ex.isExamOnly ?? false,
    // Null, not the column default: a fixture that did not set calibration must
    // not grow an `irtDiscrimination` of 1 on the way to the client.
    irtDifficulty: ex.irtDifficulty ?? null,
    irtDiscrimination: ex.irtDiscrimination ?? null,
    medianElapsedMs: ex.medianElapsedMs ?? null,
  });
  return id;
}

export interface ReviewCardSeed {
  readonly id?: string;
  readonly userId: string;
  readonly wordSenseId?: string | null;
  readonly skillId?: string | null;
  readonly phoneme?: string | null;
  readonly collocation?: string | null;
  readonly direction?: string;
  readonly state?: 'new' | 'learning' | 'review' | 'relearning' | 'suspended';
  readonly dueAt?: string | null;
  readonly reps?: number;
  readonly lapses?: number;
  readonly scheduledDays?: number | null;
  readonly introducedAt?: string | null;
  readonly suspendedAt?: string | null;
  readonly maturedAt?: string | null;
  readonly stability?: number | null;
  readonly difficulty?: number | null;
  readonly elapsedDays?: number | null;
  readonly lastReviewAt?: string | null;
}

export async function seedReviewCard(db: Database, card: ReviewCardSeed): Promise<string> {
  const target = cardTarget(card);
  const id = card.id ?? randomUUID();
  const fresh = (card.state ?? 'review') === 'new';
  await db.insert(srsCards).values({
    id,
    userId: card.userId,
    targetType: target.targetType,
    wordSenseId: target.wordSenseId,
    skillId: target.skillId,
    phoneme: target.phoneme,
    collocation: target.collocation,
    direction: card.direction ?? 'recognition',
    state: card.state ?? 'review',
    stability: card.stability === undefined ? (fresh ? null : 4) : card.stability,
    difficulty: card.difficulty === undefined ? (fresh ? null : 5) : card.difficulty,
    dueAt: card.dueAt === undefined ? null : card.dueAt,
    lastReviewAt: card.lastReviewAt === undefined ? null : card.lastReviewAt,
    reps: card.reps ?? 0,
    lapses: card.lapses ?? 0,
    elapsedDays: card.elapsedDays === undefined ? null : card.elapsedDays,
    scheduledDays: card.scheduledDays === undefined ? null : card.scheduledDays,
    introducedAt: card.introducedAt === undefined ? null : card.introducedAt,
    suspendedAt: card.suspendedAt === undefined ? null : card.suspendedAt,
    maturedAt: card.maturedAt === undefined ? null : card.maturedAt,
  });
  return id;
}

function cardTarget(card: ReviewCardSeed): {
  targetType: string;
  wordSenseId: string | null;
  skillId: string | null;
  phoneme: string | null;
  collocation: string | null;
} {
  if (card.wordSenseId != null) {
    return {
      targetType: 'word_sense',
      wordSenseId: card.wordSenseId,
      skillId: null,
      phoneme: null,
      collocation: null,
    };
  }
  if (card.skillId != null) {
    return {
      targetType: 'skill',
      wordSenseId: null,
      skillId: card.skillId,
      phoneme: null,
      collocation: null,
    };
  }
  if (card.phoneme != null) {
    return {
      targetType: 'phoneme',
      wordSenseId: null,
      skillId: null,
      phoneme: card.phoneme,
      collocation: null,
    };
  }
  if (card.collocation != null) {
    return {
      targetType: 'collocation',
      wordSenseId: null,
      skillId: null,
      phoneme: null,
      collocation: card.collocation,
    };
  }
  throw new Error('review fixture card needs exactly one target');
}

type ContentStatus = 'draft' | 'in_review' | 'live' | 'archived';

/**
 * One `lesson_words` row, and the course, unit and lesson it hangs on.
 *
 * Pass `courseId` to add another unit to a course this already created.
 * Pass `unitId` to insert that id (the tie-break tests need a known order).
 * Pass `lessonId` to add another word to a lesson this already created and
 * insert nothing else — two senses introduced by one unit.
 */
export interface ReviewTeachingSeed {
  readonly courseId?: string;
  readonly unitId?: string;
  readonly unitOrdinal?: number;
  readonly unitStatus?: ContentStatus;
  readonly lessonId?: string;
  readonly lessonOrdinal?: number;
  readonly lessonStatus?: ContentStatus;
  readonly wordId: string;
  readonly senseId?: string | null;
  readonly role?: 'teaches' | 'reviews';
}

export async function seedReviewTeaching(
  db: Database,
  row: ReviewTeachingSeed,
): Promise<{ courseId: string; unitId: string; lessonId: string }> {
  if (row.lessonId !== undefined) {
    if (row.courseId === undefined || row.unitId === undefined) {
      throw new Error('review fixture lesson word needs the course and unit of its lesson');
    }
    await db.insert(lessonWords).values({
      lessonId: row.lessonId,
      wordId: row.wordId,
      senseId: row.senseId ?? null,
      role: row.role ?? 'teaches',
    });
    return { courseId: row.courseId, unitId: row.unitId, lessonId: row.lessonId };
  }

  if (row.unitOrdinal === undefined) {
    throw new Error('review fixture teaching needs a unit ordinal');
  }

  let courseId = row.courseId;
  if (courseId === undefined) {
    courseId = randomUUID();
    await db.insert(courses).values({
      id: courseId,
      slug: `rq-${courseId}`,
      titleKey: 'course.review_fixture',
      status: 'live',
    });
  }

  const unitId = row.unitId ?? randomUUID();
  await db.insert(units).values({
    id: unitId,
    courseId,
    slug: `rq-${unitId}`,
    ordinal: row.unitOrdinal,
    band: 'beginner',
    cefr: 'A1',
    status: row.unitStatus ?? 'live',
  });

  const lessonId = randomUUID();
  await db.insert(lessons).values({
    id: lessonId,
    unitId,
    slug: `rq-${lessonId}`,
    ordinal: row.lessonOrdinal ?? 1,
    status: row.lessonStatus ?? 'live',
  });

  await db.insert(lessonWords).values({
    lessonId,
    wordId: row.wordId,
    senseId: row.senseId ?? null,
    role: row.role ?? 'teaches',
  });

  return { courseId, unitId, lessonId };
}
