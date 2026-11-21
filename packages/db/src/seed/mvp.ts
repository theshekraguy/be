/**
 * The T-008 seed — the minimum content for one `mcq_text` end to end.
 *
 * **Not learner content.** `I6` requires a human to approve every item that reaches
 * a learner, and `I5` governs where real content may come from (`21 §2`). This is a
 * development fixture: one hand-written question whose only job is to prove the
 * database, the engine, the API and the app meet. The real pipeline is T-011→T-018.
 *
 * Idempotent, by deterministic ids rather than `ON CONFLICT` on a natural key: the
 * script can be re-run against a database that already has it, which is what makes
 * it usable as a test fixture and in CI.
 */
import { eq, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { courses, exercises, lessons, units, wordSenses, words } from '../schema/curriculum.js';
import { quests } from '../schema/gamification.js';
import { translations } from '../schema/translations.js';
import { users } from '../schema/identity.js';
import { CONTENT_LOCALE } from '../contentLocale.js';

/** Fixed ids so a re-run updates rather than duplicates, and tests can hardcode them. */
export const SEED_IDS = {
  course: '01932000-0000-7000-8000-000000000001',
  unit: '01932000-0000-7000-8000-000000000002',
  lesson: '01932000-0000-7000-8000-000000000003',
  exercise: '01932000-0000-7000-8000-000000000004',
  /** A second item of a type the engine does NOT grade (`sentence_transform`), so the
   *  unsupported-type path stays reachable in tests. */
  unsupportedExercise: '01932000-0000-7000-8000-000000000007',
  /**
   * A second lesson whose only item is `mcq_text`, so a session on it can be
   * answered in full and COMPLETED today (T-026). The first lesson cannot: its second
   * item is a type the server does not grade until T-027.
   */
  completableLesson: '01932000-0000-7000-8000-000000000008',
  completableExercise: '01932000-0000-7000-8000-000000000009',
  word: '01932000-0000-7000-8000-000000000005',
  sense: '01932000-0000-7000-8000-000000000006',
} as const;

/**
 * One `mcq_text` item. The prompt is bilingual (I1) and the options are English,
 * because the learner is choosing the English word — the instruction is in Bangla,
 * the target language is not.
 */
const EXERCISE_PAYLOAD = {
  skillKey: 'vocabulary',
  prompt: {
    bn: 'ইলিশ মাছের ইংরেজি কোনটি?',
    en: 'Which English word means ইলিশ?',
  },
  options: [
    { id: 'a', text: 'Hilsa' },
    { id: 'b', text: 'Prawn' },
    { id: 'c', text: 'Carp' },
    { id: 'd', text: 'Catfish' },
  ],
} as const;

/**
 * The item needs a word sense, not just a lesson: `srs_card_target_exactly_one`
 * requires a card to point at exactly one of a sense, a skill, a phoneme or a
 * collocation (`06 §7.1`). An exercise with no target cannot produce a card, and
 * without a card nothing reaches the memory engine (I3).
 */
const ANSWER_KEY = {
  exerciseId: SEED_IDS.exercise,
  type: 'mcq_text',
  correct: 'a',
  alternates: [],
} as const;

export interface SeedResult {
  readonly lessonId: string;
  readonly exerciseId: string;
  readonly senseId: string;
}

export async function seedMvp(db: Database): Promise<SeedResult> {
  await db
    .insert(courses)
    .values({
      id: SEED_IDS.course,
      slug: 'bn-en-core',
      titleKey: 'course.bn_en_core',
      status: 'live',
    })
    .onConflictDoUpdate({ target: courses.id, set: { status: 'live' } });

  await db
    .insert(units)
    .values({
      id: SEED_IDS.unit,
      courseId: SEED_IDS.course,
      slug: 'u01-first-words',
      ordinal: 1,
      band: 'beginner',
      cefr: 'A1',
      status: 'live',
    })
    .onConflictDoUpdate({ target: units.id, set: { status: 'live' } });

  await db
    .insert(lessons)
    .values({
      id: SEED_IDS.lesson,
      unitId: SEED_IDS.unit,
      slug: 'l01-hello',
      ordinal: 1,
      kind: 'lesson',
      estimatedMinutes: 1,
      status: 'live',
    })
    .onConflictDoUpdate({ target: lessons.id, set: { status: 'live' } });

  await db
    .insert(words)
    .values({
      id: SEED_IDS.word,
      lemma: 'hilsa',
      pos: ['noun'],
      cefr: 'A1',
      band: 'beginner',
      status: 'live',
    })
    .onConflictDoUpdate({ target: words.id, set: { status: 'live' } });

  await db
    .insert(wordSenses)
    .values({
      id: SEED_IDS.sense,
      wordId: SEED_IDS.word,
      ordinal: 1,
      pos: 'noun',
      defSimpleEn: 'A silver river fish eaten across Bengal.',
      status: 'live',
    })
    .onConflictDoUpdate({ target: wordSenses.id, set: { status: 'live' } });

  // The Bangla gloss goes in `translations`, never in a `gloss_bn` column on the
  // word — `05 §6` keeps the word language-neutral so a second L1 can be added
  // without a migration (CLAUDE.md §7).
  await db
    .insert(translations)
    .values({
      entityType: 'word_sense',
      entityId: SEED_IDS.sense,
      locale: CONTENT_LOCALE.bn,
      field: 'gloss',
      value: 'ইলিশ',
      status: 'live',
    })
    .onConflictDoUpdate({
      target: [
        translations.entityType,
        translations.entityId,
        translations.locale,
        translations.field,
      ],
      set: { value: 'ইলিশ', status: 'live' },
    });

  await db
    .insert(exercises)
    .values({
      id: SEED_IDS.exercise,
      lessonId: SEED_IDS.lesson,
      type: 'mcq_text',
      ordinal: 1,
      payload: EXERCISE_PAYLOAD,
      answerKey: ANSWER_KEY,
      wordId: SEED_IDS.word,
      senseId: SEED_IDS.sense,
      cefr: 'A1',
      // Calibration values a real item would carry after ~200 responses
      // (`07 §4.1`). Present so the serialiser's optional fields are exercised.
      irtDifficulty: -1.2,
      irtDiscrimination: 0.9,
      medianElapsedMs: 4200,
      status: 'live',
    })
    .onConflictDoUpdate({
      target: exercises.id,
      // Every field the fixture owns, not just the payload: a partial update leaves
      // a re-seeded row half-old, and a missing `sense_id` is invisible until the
      // first answer fails on `srs_card_target_exactly_one`.
      set: {
        payload: EXERCISE_PAYLOAD,
        answerKey: ANSWER_KEY,
        wordId: SEED_IDS.word,
        senseId: SEED_IDS.sense,
        ordinal: 1,
        cefr: 'A1',
        irtDifficulty: -1.2,
        irtDiscrimination: 0.9,
        medianElapsedMs: 4200,
        status: 'live',
      },
    });

  await db
    .insert(exercises)
    .values({
      id: SEED_IDS.unsupportedExercise,
      lessonId: SEED_IDS.lesson,
      type: 'sentence_transform',
      ordinal: 2,
      payload: {
        skillKey: 'grammar',
        prompt: { bn: 'প্রশ্ন বানাও', en: 'Make it a question' },
        sentence: 'Hilsa is a fish.',
        transform: 'statement_to_question',
      },
      answerKey: {
        exerciseId: SEED_IDS.unsupportedExercise,
        type: 'sentence_transform',
        correct: 'Is hilsa a fish?',
        alternates: [],
      },
      wordId: SEED_IDS.word,
      senseId: SEED_IDS.sense,
      cefr: 'A1',
      status: 'live',
    })
    .onConflictDoUpdate({
      target: exercises.id,
      // Every field the fixture owns — the same rule as the item above. A partial
      // upsert leaves a re-seeded row half-old, and the first failure is a contract
      // violation three layers away.
      set: {
        payload: {
          skillKey: 'grammar',
          prompt: { bn: 'প্রশ্ন বানাও', en: 'Make it a question' },
          sentence: 'Hilsa is a fish.',
          transform: 'statement_to_question',
        },
        answerKey: {
          exerciseId: SEED_IDS.unsupportedExercise,
          type: 'sentence_transform',
          correct: 'Is hilsa a fish?',
          alternates: [],
        },
        // The type changed once (T-028 began grading `type_translate_en`); a re-seed
        // must carry it, or an old database keeps a graded "unsupported" item.
        type: 'sentence_transform',
        wordId: SEED_IDS.word,
        senseId: SEED_IDS.sense,
        ordinal: 2,
        cefr: 'A1',
        status: 'live',
      },
    });

  await db
    .insert(lessons)
    .values({
      id: SEED_IDS.completableLesson,
      unitId: SEED_IDS.unit,
      slug: 'l02-hilsa-again',
      ordinal: 2,
      kind: 'lesson',
      estimatedMinutes: 1,
      status: 'live',
    })
    .onConflictDoUpdate({ target: lessons.id, set: { status: 'live', ordinal: 2 } });

  const completableKey = { ...ANSWER_KEY, exerciseId: SEED_IDS.completableExercise };
  await db
    .insert(exercises)
    .values({
      id: SEED_IDS.completableExercise,
      lessonId: SEED_IDS.completableLesson,
      type: 'mcq_text',
      ordinal: 1,
      payload: EXERCISE_PAYLOAD,
      answerKey: completableKey,
      wordId: SEED_IDS.word,
      senseId: SEED_IDS.sense,
      cefr: 'A1',
      status: 'live',
    })
    .onConflictDoUpdate({
      target: exercises.id,
      // Every field the fixture owns — the same rule as the items above.
      set: {
        payload: EXERCISE_PAYLOAD,
        answerKey: completableKey,
        wordId: SEED_IDS.word,
        senseId: SEED_IDS.sense,
        ordinal: 1,
        cefr: 'A1',
        status: 'live',
      },
    });

  return {
    lessonId: SEED_IDS.lesson,
    exerciseId: SEED_IDS.exercise,
    senseId: SEED_IDS.sense,
  };
}

/**
 * **There is no teardown, and there cannot be one today.**
 *
 * Every delete that reaches a ledger row is rejected by the append-only trigger:
 * deleting the fixture word cascades into `tree_word_journal`, and deleting a learner
 * cascades into `xp_events`. So `seedMvp` upserts and is safe to re-run, and tests
 * take a fresh learner each rather than cleaning up after themselves.
 *
 * This is also why **account deletion does not currently work at all**, which `T-058`
 * needs for Play policy. See DBQ5 in `06 §17`.
 */

/**
 * Creates an additional learner. Tests take one each rather than deleting history
 * between cases — the ledgers are append-only, so "clean up afterwards" is not a
 * thing that exists here.
 */
export async function seedLearner(db: Database, id: string): Promise<string> {
  await db
    .insert(users)
    .values({
      id,
      username: `test-${id.slice(0, 8)}`,
      email: `test-${id.slice(0, 8)}@boro-eilish.test`,
      status: 'active',
    })
    .onConflictDoNothing();
  return id;
}

/** True when the fixture is present — so a caller can skip a redundant seed. */
export async function isSeeded(db: Database): Promise<boolean> {
  const rows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(exercises)
    .where(eq(exercises.id, SEED_IDS.exercise));
  return (rows[0]?.n ?? 0) > 0;
}

/**
 * A daily-quest pool for tests and the dev fixture (T-038b). Two volume quests and
 * one quality quest, all completable by one perfect lesson, plus one quest with NO
 * titles — `assignDailyQuests` must never serve it (I1). Upserts; no teardown (P17).
 */
export const SEED_QUESTS = {
  lessons: '01932000-0000-7000-8000-0000000000a1',
  xp: '01932000-0000-7000-8000-0000000000a2',
  perfect: '01932000-0000-7000-8000-0000000000a3',
  untitled: '01932000-0000-7000-8000-0000000000a4',
} as const;

export async function seedQuestFixtures(db: Database): Promise<void> {
  const pool = [
    {
      id: SEED_QUESTS.lessons,
      slug: 'fixture-one-lesson',
      metric: 'lessons',
      target: 1,
      bn: 'একটা পাঠ শেষ করো',
      en: 'Finish a lesson',
    },
    {
      id: SEED_QUESTS.xp,
      slug: 'fixture-ten-xp',
      metric: 'xp',
      target: 10,
      bn: '১০ XP অর্জন করো',
      en: 'Earn 10 XP',
    },
    {
      id: SEED_QUESTS.perfect,
      slug: 'fixture-perfect',
      metric: 'perfect_lesson',
      target: 1,
      bn: 'একটা পাঠ নির্ভুল করো',
      en: 'Get a lesson perfect',
    },
    {
      id: SEED_QUESTS.untitled,
      slug: 'fixture-untitled',
      metric: 'lessons',
      target: 1,
      bn: null,
      en: null,
    },
  ] as const;
  for (const q of pool) {
    await db
      .insert(quests)
      .values({
        id: q.id,
        slug: q.slug,
        scope: 'daily',
        metric: q.metric,
        target: q.target,
        weight: 1,
        status: 'live',
      })
      .onConflictDoUpdate({ target: quests.id, set: { status: 'live', target: q.target } });
    for (const [locale, value] of [
      [CONTENT_LOCALE.bn, q.bn],
      [CONTENT_LOCALE.en, q.en],
    ] as const) {
      if (value === null) continue;
      await db
        .insert(translations)
        .values({
          entityType: 'quest',
          entityId: q.id,
          locale,
          field: 'title',
          value,
          status: 'live',
        })
        .onConflictDoUpdate({
          target: [
            translations.entityType,
            translations.entityId,
            translations.locale,
            translations.field,
          ],
          set: { value, status: 'live' },
        });
    }
  }
}
