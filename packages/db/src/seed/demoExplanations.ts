/**
 * Dev-only demo content for the "বুঝিয়ে দাও" sheet on a phone (T-029b).
 *
 * **Not learner content (I6).** Obviously-draft text so it is never mistaken for
 * reviewed curriculum. Not run in tests or CI — only via
 * `pnpm --filter @boro/db seed:explanations`.
 *
 * Idempotent fixed ids. Links the T-008 completable demo exercise to a skill
 * that has live tier-1 and tier-2 explanations.
 */
import { eq } from 'drizzle-orm';
import type { Database } from '../client.js';
import { exercises, skillExplanations, skills } from '../schema/curriculum.js';
import { translations } from '../schema/translations.js';
import { SEED_IDS } from './mvp.js';

/** Fixed ids so a re-run updates rather than duplicates. */
export const DEMO_EXPLAIN_IDS = {
  skill: '01932000-0000-7000-8000-0000000000b1',
  tier1: '01932000-0000-7000-8000-0000000000b2',
  tier2: '01932000-0000-7000-8000-0000000000b3',
} as const;

/** DRAFT — not for learners. Phone-check copy only. */
const TIER1 = {
  rule: {
    bn: '[DRAFT] a/an দিয়ে একটা বোঝায়।',
    en: '[DRAFT] a/an means one of something.',
  },
  warning: {
    bn: '[DRAFT] বাংলায় a/an প্রায়ই বাদ পড়ে।',
    en: '[DRAFT] Bangla often drops a/an.',
  },
  examples: [
    { en: '[DRAFT] I have a fish.', bn: '[DRAFT] আমার একটা মাছ আছে।' },
    { en: '[DRAFT] She has an idea.', bn: '[DRAFT] তার একটা আইডিয়া আছে।' },
  ],
} as const;

/** DRAFT — simpler tier for a second miss. */
const TIER2 = {
  rule: {
    bn: '[DRAFT] একটা জিনিসের আগে a বা an বসাও।',
    en: '[DRAFT] Put a or an before one thing.',
  },
  warning: {
    bn: '[DRAFT] "I have fish" বললে একটা বোঝায় না।',
    en: '[DRAFT] "I have fish" does not mean one fish.',
  },
  examples: [
    { en: '[DRAFT] a cat', bn: '[DRAFT] একটা বিড়াল' },
    { en: '[DRAFT] an apple', bn: '[DRAFT] একটা আপেল' },
  ],
} as const;

export interface DemoExplanationSeedResult {
  readonly skillId: string;
  readonly tier1Id: string;
  readonly tier2Id: string;
  readonly exerciseId: string;
}

async function upsertExplanation(
  db: Database,
  opts: {
    readonly id: string;
    readonly skillId: string;
    readonly tier: 1 | 2;
    readonly rule: { readonly bn: string; readonly en: string };
    readonly warning: { readonly bn: string; readonly en: string };
    readonly examples: readonly { readonly en: string; readonly bn: string }[];
  },
): Promise<void> {
  await db
    .insert(skillExplanations)
    .values({
      id: opts.id,
      skillId: opts.skillId,
      tier: opts.tier,
      ruleKey: `demo-rule-${opts.id}`,
      examples: [...opts.examples],
      bdErrorWarningKey: `demo-warn-${opts.id}`,
      status: 'live',
    })
    .onConflictDoUpdate({
      target: skillExplanations.id,
      set: {
        tier: opts.tier,
        examples: [...opts.examples],
        status: 'live',
        ruleKey: `demo-rule-${opts.id}`,
        bdErrorWarningKey: `demo-warn-${opts.id}`,
      },
    });

  for (const locale of ['bn-BD', 'en'] as const) {
    await db
      .insert(translations)
      .values({
        entityType: 'skill_explanation',
        entityId: opts.id,
        locale,
        field: 'rule',
        value: locale === 'bn-BD' ? opts.rule.bn : opts.rule.en,
        status: 'live',
      })
      .onConflictDoUpdate({
        target: [
          translations.entityType,
          translations.entityId,
          translations.locale,
          translations.field,
        ],
        set: {
          value: locale === 'bn-BD' ? opts.rule.bn : opts.rule.en,
          status: 'live',
        },
      });

    await db
      .insert(translations)
      .values({
        entityType: 'skill_explanation',
        entityId: opts.id,
        locale,
        field: 'bd_error_warning',
        value: locale === 'bn-BD' ? opts.warning.bn : opts.warning.en,
        status: 'live',
      })
      .onConflictDoUpdate({
        target: [
          translations.entityType,
          translations.entityId,
          translations.locale,
          translations.field,
        ],
        set: {
          value: locale === 'bn-BD' ? opts.warning.bn : opts.warning.en,
          status: 'live',
        },
      });
  }
}

/**
 * Inserts one live tier-1 and one tier-2 explanation for the demo completable
 * exercise. Requires the T-008 MVP seed (`SEED_IDS.course` / completable exercise).
 */
export async function seedDemoExplanations(db: Database): Promise<DemoExplanationSeedResult> {
  await db
    .insert(skills)
    .values({
      id: DEMO_EXPLAIN_IDS.skill,
      courseId: SEED_IDS.course,
      slug: 'demo-articles-draft',
      skillGroup: 'grammar',
      band: 'beginner',
      cefr: 'A1',
      status: 'live',
      prerequisites: [],
    })
    .onConflictDoUpdate({
      target: skills.id,
      set: { status: 'live', slug: 'demo-articles-draft' },
    });

  await upsertExplanation(db, {
    id: DEMO_EXPLAIN_IDS.tier1,
    skillId: DEMO_EXPLAIN_IDS.skill,
    tier: 1,
    rule: TIER1.rule,
    warning: TIER1.warning,
    examples: TIER1.examples,
  });

  await upsertExplanation(db, {
    id: DEMO_EXPLAIN_IDS.tier2,
    skillId: DEMO_EXPLAIN_IDS.skill,
    tier: 2,
    rule: TIER2.rule,
    warning: TIER2.warning,
    examples: TIER2.examples,
  });

  // Wire both demo mcq items so a wrong answer on either can open the sheet.
  for (const exerciseId of [SEED_IDS.completableExercise, SEED_IDS.exercise] as const) {
    await db
      .update(exercises)
      .set({ skillId: DEMO_EXPLAIN_IDS.skill })
      .where(eq(exercises.id, exerciseId));
  }

  return {
    skillId: DEMO_EXPLAIN_IDS.skill,
    tier1Id: DEMO_EXPLAIN_IDS.tier1,
    tier2Id: DEMO_EXPLAIN_IDS.tier2,
    exerciseId: SEED_IDS.completableExercise,
  };
}
