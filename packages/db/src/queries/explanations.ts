/**
 * "বুঝিয়ে দাও" reads — ring 3. AQ28.
 *
 * The text is `translations` rows (`entity_type = 'skill_explanation'`), never a
 * column on the skill (CLAUDE.md §7). One translations query per read. Whether the
 * sheet opens is decided in the engine; this file only loads rows.
 */
import { and, eq, gte, inArray } from 'drizzle-orm';
import type { Database } from '../client.js';
import { exercises, skillExplanations } from '../schema/curriculum.js';
import { srsReviews } from '../schema/learning.js';
import { translations } from '../schema/translations.js';
import { CONTENT_LOCALE, CONTENT_LOCALES } from '../contentLocale.js';

/** The locales an explanation is allowed to be served in (AQ28). `bn-BD`, not `bn`. */
const EXPLANATION_LOCALES = CONTENT_LOCALES;

const EXPLANATION_FIELDS = ['rule', 'bd_error_warning'] as const;

export interface ServableExplanation {
  readonly id: string;
  readonly tier: 1 | 2;
}

/**
 * Live explanations of this skill that GET would actually return: status `live`,
 * and a live `rule` in both locales. A tier that would 404 is not offered on an
 * answer, so the client is never handed an id it cannot open.
 */
export async function listServableSkillExplanations(
  db: Database,
  skillId: string,
): Promise<ServableExplanation[]> {
  const rows = await db
    .select({
      id: skillExplanations.id,
      tier: skillExplanations.tier,
      locale: translations.locale,
    })
    .from(skillExplanations)
    .leftJoin(
      translations,
      and(
        eq(translations.entityType, 'skill_explanation'),
        eq(translations.entityId, skillExplanations.id),
        eq(translations.field, 'rule'),
        inArray(translations.locale, [...EXPLANATION_LOCALES]),
        eq(translations.status, 'live'),
      ),
    )
    .where(and(eq(skillExplanations.skillId, skillId), eq(skillExplanations.status, 'live')));

  const localesById = new Map<string, { tier: number; locales: Set<string> }>();
  for (const row of rows) {
    let entry = localesById.get(row.id);
    if (entry === undefined) {
      entry = { tier: row.tier, locales: new Set() };
      localesById.set(row.id, entry);
    }
    if (row.locale !== null) entry.locales.add(row.locale);
  }

  const servable: ServableExplanation[] = [];
  for (const [id, entry] of localesById) {
    if (entry.tier !== 1 && entry.tier !== 2) continue;
    if (!entry.locales.has(CONTENT_LOCALE.bn) || !entry.locales.has(CONTENT_LOCALE.en)) continue;
    servable.push({ id, tier: entry.tier });
  }
  return servable;
}

export interface ExplanationText {
  readonly bn?: string;
  readonly en?: string;
}

export interface LiveExplanationRow {
  readonly id: string;
  readonly skillId: string;
  readonly tier: 1 | 2;
  readonly examples: unknown;
  readonly rule: ExplanationText;
  readonly warning: ExplanationText;
}

/**
 * A live explanation and every learner-facing string it has, in one translations
 * read. Null when the row is missing or not live — draft and missing are the same
 * answer, so a learner cannot tell an unpublished sheet exists.
 */
export async function loadLiveExplanation(
  db: Database,
  id: string,
): Promise<LiveExplanationRow | null> {
  const found = await db
    .select({
      id: skillExplanations.id,
      skillId: skillExplanations.skillId,
      tier: skillExplanations.tier,
      examples: skillExplanations.examples,
    })
    .from(skillExplanations)
    .where(and(eq(skillExplanations.id, id), eq(skillExplanations.status, 'live')))
    .limit(1);
  const row = found[0];
  if (row === undefined || (row.tier !== 1 && row.tier !== 2)) return null;

  const texts = await db
    .select({
      locale: translations.locale,
      field: translations.field,
      value: translations.value,
    })
    .from(translations)
    .where(
      and(
        eq(translations.entityType, 'skill_explanation'),
        eq(translations.entityId, id),
        inArray(translations.field, [...EXPLANATION_FIELDS]),
        inArray(translations.locale, [...EXPLANATION_LOCALES]),
        // A draft translation is not learner-facing (I6). The row's own status is
        // the publish gate; this is the same bar on the string itself.
        eq(translations.status, 'live'),
      ),
    );

  const rule: { bn?: string; en?: string } = {};
  const warning: { bn?: string; en?: string } = {};
  for (const text of texts) {
    const slot = text.field === 'rule' ? rule : text.field === 'bd_error_warning' ? warning : null;
    if (slot === null) continue;
    if (text.locale === CONTENT_LOCALE.bn) slot.bn = text.value;
    else if (text.locale === CONTENT_LOCALE.en) slot.en = text.value;
  }

  return {
    id: row.id,
    skillId: row.skillId,
    tier: row.tier,
    examples: row.examples,
    rule,
    warning,
  };
}

/**
 * Wrong answers already stored for this session.
 *
 * Rating 1 is FSRS AGAIN, the only rating a wrong answer gets (`07 §2.2`). The
 * current answer is included once `recordReview` has appended it, which is what
 * `explainDecision` expects. A correct answer (rating 2–4) does not count, and
 * neither does a wrong answer in another session.
 *
 * `reviewed_at >= startedAt` is the bound (`06 §16`). There is no index on
 * `session_id`; `srs_reviews_user_idx (user_id, reviewed_at DESC)` ranges from
 * the session start, so a learner's older reviews stay out of the scan.
 * `srs_reviews` is not monthly-partitioned. `session_id` stays in the filter so
 * a review written after this session started, but belonging to another
 * session, is still not this session's.
 */
export async function countSessionWrongs(
  db: Database,
  args: {
    readonly userId: string;
    readonly sessionId: string;
    readonly exerciseId: string;
    readonly skillId: string;
    /** `lesson_sessions.started_at`. Reviews before it are another session's. */
    readonly startedAt: string;
  },
): Promise<{ readonly wrongOnItem: number; readonly wrongOnSkill: number }> {
  const rows = await db
    .select({
      exerciseId: srsReviews.exerciseId,
      skillId: exercises.skillId,
    })
    .from(srsReviews)
    .innerJoin(exercises, eq(exercises.id, srsReviews.exerciseId))
    .where(
      and(
        eq(srsReviews.userId, args.userId),
        gte(srsReviews.reviewedAt, args.startedAt),
        eq(srsReviews.sessionId, args.sessionId),
        eq(srsReviews.rating, 1),
      ),
    );

  let wrongOnItem = 0;
  let wrongOnSkill = 0;
  for (const row of rows) {
    if (row.exerciseId === args.exerciseId) wrongOnItem += 1;
    if (row.skillId === args.skillId) wrongOnSkill += 1;
  }
  return { wrongOnItem, wrongOnSkill };
}
