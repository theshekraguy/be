import {
  lastActiveBefore,
  listWiltDays,
  listWiltLearners,
  setForestVigour,
  type Database,
} from '@boro/db';
import {
  C,
  VIGOUR_FLOOR,
  addDays,
  daysBetween,
  localDate,
  vigourFromHistory,
  type LocalDate,
} from '@boro/learning-engine';

/** Learners per batch: one `IN (…)` list per read, small enough for Postgres to plan well. */
const BATCH = 500;

/**
 * The `tree-wilt` job (`06 §13`, `07 §13.3`, `24 §5` P92): load each learner's recent
 * days → `vigourFromHistory` → store it on their trees. Idempotent, because the value is
 * replayed from the streak ledger, not stepped from the stored one: a double run, or a
 * run an hour later, writes the same number.
 *
 * Each learner's today comes from the offset recorded on their newest XP event, never the
 * server's zone (CLAUDE.md §5). A missed day is the one the streak engine would see.
 * A freeze covers one missed day (`gamify/streak.ts`): the `frozen` event is written on the
 * return day, so the day it covered is the one before; a learner still away after exactly
 * one missed day, holding a freeze, will have it used for that day.
 *
 * Returns how many trees changed.
 */
export async function refreshTreeVigour(db: Database, nowMs: number): Promise<number> {
  const from = addDays(localDate(nowMs, 0), -C.forest.wiltLookbackDays);
  const learners = (await listWiltLearners(db)).filter(
    (l) =>
      l.tzOffsetMinutes !== null &&
      // Away since before the window with every tree already floored: nothing can move.
      !(
        (l.lastActiveDate === null || l.lastActiveDate < from) &&
        l.minVigour === VIGOUR_FLOOR &&
        l.maxVigour === VIGOUR_FLOOR
      ),
  );

  let updated = 0;
  for (let i = 0; i < learners.length; i += BATCH) {
    const batch = learners.slice(i, i + BATCH);
    const ids = batch.map((l) => l.userId);
    const [days, before] = await Promise.all([
      listWiltDays(db, ids, from),
      lastActiveBefore(db, ids, from),
    ]);
    const active = new Map<string, Set<LocalDate>>();
    const suspended = new Map<string, Set<LocalDate>>();
    const add = (m: Map<string, Set<LocalDate>>, id: string, day: LocalDate): void => {
      const set = m.get(id) ?? new Set<LocalDate>();
      set.add(day);
      m.set(id, set);
    };
    for (const d of days) {
      if (d.kind === 'extended' || d.kind === 'broken') add(active, d.userId, d.localDate);
      else if (d.kind === 'vacation') add(suspended, d.userId, d.localDate);
      else add(suspended, d.userId, addDays(d.localDate, -1));
    }

    const vigour = new Map<string, number>();
    for (const l of batch) {
      const today = localDate(nowMs, l.tzOffsetMinutes ?? 0);
      if (
        l.lastActiveDate !== null &&
        l.freezesHeld > 0 &&
        daysBetween(l.lastActiveDate, today) === 2
      ) {
        add(suspended, l.userId, addDays(l.lastActiveDate, 1));
      }
      vigour.set(
        l.userId,
        vigourFromHistory({
          today,
          from,
          lastActiveBefore: before.get(l.userId) ?? null,
          activeDays: active.get(l.userId) ?? new Set(),
          suspendedDays: suspended.get(l.userId) ?? new Set(),
        }),
      );
    }
    updated += await setForestVigour(db, vigour);
  }
  return updated;
}
