/**
 * Due cards the session can actually show — shared by the review queue and lesson
 * injection (I3). Ordering and the cap stay in `buildReviewQueue`; this only turns
 * rows into the `{card, exercise}` pairs that function consumes.
 *
 * A due card with no servable exercise is dropped before the cap (07 §15 GQ12).
 * It is not queued and it does not take a slot. Nothing is written.
 */
import {
  allowedReviewExerciseTypes,
  pickReviewExercise,
  type Card,
  type DueCard,
} from '@boro/learning-engine';
import {
  listDueCards,
  listEarliestUnitsForSenses,
  listReviewExercises,
  type Database,
  type ReviewCardRow,
  type ReviewExerciseRow,
} from '@boro/db';

export interface ServableDue {
  readonly row: ReviewCardRow;
  readonly due: DueCard;
  readonly exercise: ReviewExerciseRow;
}

export async function loadServableDue(
  db: Database,
  userId: string,
  nowIso: string,
): Promise<ServableDue[]> {
  const dueRows = await listDueCards(db, userId, nowIso);
  const senseIds = uniqueIds(dueRows.map((row) => row.wordSenseId));
  const [exercises, unitBySense] = await Promise.all([
    listReviewExercises(db, senseIds, uniqueIds(dueRows.map((row) => row.skillId))),
    listEarliestUnitsForSenses(db, senseIds),
  ]);

  const servable: ServableDue[] = [];
  for (const row of dueRows) {
    const allowed = allowedReviewExerciseTypes(row.state, row.scheduledDays ?? 0);
    const picked = pickReviewExercise(candidatesFor(row, exercises), allowed, row.reps);
    if (picked === null) continue;
    servable.push({
      row,
      due: { card: toEngineCard(row), skillKey: skillKeyFor(row, unitBySense) },
      exercise: picked,
    });
  }
  return servable;
}

/**
 * What `buildReviewQueue` groups by (`07 §15` GQ11).
 *
 * A skill card uses the skill's slug. A word-sense card uses `unit:<id>` of the
 * earliest live unit that introduces it: a `lesson_words` row with `role =
 * 'teaches'`, matched on `sense_id`, or on `word_id` when `sense_id` is null, and
 * only when the lesson and the unit are both `live`. Earliest is the lowest
 * `units.ordinal`, then `units.id`. No such unit keeps `word_sense:<sense_id>`,
 * so two untaught senses do not share a bucket. A phoneme card and a collocation
 * card keep their own key.
 */
function skillKeyFor(row: ReviewCardRow, unitBySense: ReadonlyMap<string, string>): string {
  if (row.skillSlug !== null) return row.skillSlug;
  if (row.wordSenseId !== null) {
    const unitId = unitBySense.get(row.wordSenseId);
    if (unitId !== undefined) return `unit:${unitId}`;
    return `word_sense:${row.wordSenseId}`;
  }
  if (row.phoneme !== null) return `phoneme:${row.phoneme}`;
  if (row.collocation !== null) return `collocation:${row.collocation}`;
  return row.id;
}

function candidatesFor(
  row: ReviewCardRow,
  rows: readonly ReviewExerciseRow[],
): ReviewExerciseRow[] {
  if (row.wordSenseId !== null) return rows.filter((e) => e.senseId === row.wordSenseId);
  if (row.skillId !== null) return rows.filter((e) => e.skillId === row.skillId);
  // TODO(spec): the brief matches exercises for word_sense and skill only.
  return [];
}

function uniqueIds(ids: readonly (string | null)[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (id === null || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * The queue comparator reads `state`, `due` and `scheduledDays` only.
 *
 * `learningSteps` is 0 because `srs_cards` has no column for it (DBQ4). This path
 * does not schedule, so the missing step cannot change the order or the card the
 * client sees.
 *
 * A null `scheduledDays` is "no interval yet". `overdueRatio` already treats 0
 * that way (it compares against one day rather than dividing by zero).
 */
function toEngineCard(row: ReviewCardRow): Card {
  return {
    state: row.state,
    stability: row.stability ?? 0,
    difficulty: row.difficulty ?? 1,
    due: Date.parse(row.dueAt),
    lastReviewAt: row.lastReviewAt === null ? null : Date.parse(row.lastReviewAt),
    reps: row.reps,
    lapses: row.lapses,
    elapsedDays: row.elapsedDays ?? 0,
    scheduledDays: row.scheduledDays ?? 0,
    learningSteps: 0,
    maturedAt: row.maturedAt === null ? null : Date.parse(row.maturedAt),
  };
}
