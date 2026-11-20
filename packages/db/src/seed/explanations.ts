/**
 * Fixtures for the explanation read. Not learner content (I6): a test row so the
 * sheet can be loaded. Nothing here deletes.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Database } from '../client.js';
import { exercises, skillExplanations, skills } from '../schema/curriculum.js';
import { translations } from '../schema/translations.js';

type ContentStatus = 'draft' | 'in_review' | 'live' | 'archived';
type ExplanationLocale = 'bn-BD' | 'en';

export interface SeededExplanation {
  readonly skillId: string;
  readonly explanationId: string;
}

const DEFAULT_RULE = { bn: 'a/an দিয়ে একটা বোঝায়।', en: 'a/an means one.' };
const DEFAULT_WARNING = {
  bn: 'বাংলায় a/an বাদ পড়ে।',
  en: 'Bangla drops a/an.',
};
const DEFAULT_EXAMPLES = [
  { en: 'I have a fish.', bn: 'আমার একটা মাছ আছে।' },
  { en: 'She has an idea.', bn: 'তার একটা আইডিয়া আছে।' },
];

/**
 * A skill explanation plus its `translations` rows.
 *
 * Pass `skillId` to add the other tier on a skill this helper already created.
 * `ruleLocales` defaults to both; dropping one is how a test proves I1's 404.
 * `exerciseIds` get this skill, so an answer on them can find the sheet.
 */
export async function seedSkillExplanation(
  db: Database,
  opts: {
    readonly courseId: string;
    readonly skillId?: string;
    readonly tier?: 1 | 2;
    readonly status?: ContentStatus;
    readonly rule?: { readonly bn: string; readonly en: string };
    readonly ruleLocales?: readonly ExplanationLocale[];
    readonly warning?: { readonly bn: string; readonly en: string } | null;
    readonly warningLocales?: readonly ExplanationLocale[];
    readonly examples?: unknown;
    readonly exerciseIds?: readonly string[];
  },
): Promise<SeededExplanation> {
  const skillId = opts.skillId ?? randomUUID();
  if (opts.skillId === undefined) {
    await db.insert(skills).values({
      id: skillId,
      courseId: opts.courseId,
      slug: `ex-${skillId}`,
      skillGroup: 'grammar',
      band: 'beginner',
      cefr: 'A1',
      status: 'live',
      prerequisites: [],
    });
  }

  const explanationId = randomUUID();
  const warning = opts.warning === undefined ? DEFAULT_WARNING : opts.warning;
  await db.insert(skillExplanations).values({
    id: explanationId,
    skillId,
    tier: opts.tier ?? 1,
    ruleKey: `rule-${explanationId}`,
    examples: opts.examples ?? DEFAULT_EXAMPLES,
    bdErrorWarningKey: warning === null ? null : `warn-${explanationId}`,
    status: opts.status ?? 'live',
  });

  const rule = opts.rule ?? DEFAULT_RULE;
  for (const locale of opts.ruleLocales ?? (['bn-BD', 'en'] as const)) {
    await db.insert(translations).values({
      entityType: 'skill_explanation',
      entityId: explanationId,
      locale,
      field: 'rule',
      value: locale === 'bn-BD' ? rule.bn : rule.en,
      status: 'live',
    });
  }
  if (warning !== null) {
    for (const locale of opts.warningLocales ?? (['bn-BD', 'en'] as const)) {
      await db.insert(translations).values({
        entityType: 'skill_explanation',
        entityId: explanationId,
        locale,
        field: 'bd_error_warning',
        value: locale === 'bn-BD' ? warning.bn : warning.en,
        status: 'live',
      });
    }
  }

  for (const exerciseId of opts.exerciseIds ?? []) {
    await db.update(exercises).set({ skillId }).where(eq(exercises.id, exerciseId));
  }
  return { skillId, explanationId };
}
