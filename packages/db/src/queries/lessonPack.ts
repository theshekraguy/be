/**
 * A unit's lesson pack, read side — ring 3. `GET /v1/learn/units/{unitId}/pack`
 * (`05 §8.4`, `24 §5` P96).
 *
 * Four reads, never N+1 (`06 §2`): the unit, its live lessons in teaching order, their
 * published snapshots (`lesson_versions`, AQ24) newest first, and every lesson title in
 * one `translations` read. Nothing is decided here; the API builds and hashes the pack.
 */
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { lessonVersions, lessons, units } from '../schema/curriculum.js';
import { translations } from '../schema/translations.js';
import { unitProgress } from '../schema/learning.js';
import { CONTENT_LOCALE, CONTENT_LOCALES } from '../contentLocale.js';

const iso = (v: string): string => new Date(v).toISOString();

export interface PackLessonRow {
  readonly lessonId: string;
  readonly ordinal: number;
  readonly kind: string;
  /** The newest snapshot of this lesson. */
  readonly lessonVersionId: string;
  readonly version: number;
  /** `publishLessonVersion`'s frozen `{ lesson, exercises, words }`. */
  readonly payload: unknown;
}

export interface UnitPackRows {
  readonly unitId: string;
  /** Live lessons that have at least one snapshot, in teaching order. */
  readonly lessons: PackLessonRow[];
  /**
   * How many snapshots exist for ANY lesson of the unit. Snapshots are insert-only, so
   * this never goes down and moves on every publish — the pack's human `version`.
   */
  readonly snapshotCount: number;
  readonly titles: ReadonlyMap<string, { bn?: string; en?: string }>;
}

/** Null when the unit does not exist or is not live. */
export async function loadUnitPack(db: Database, unitId: string): Promise<UnitPackRows | null> {
  const [unit] = await db
    .select({ id: units.id })
    .from(units)
    .where(and(eq(units.id, unitId), eq(units.status, 'live')));
  if (unit === undefined) return null;

  const live = await db
    .select({ id: lessons.id, ordinal: lessons.ordinal, kind: lessons.kind })
    .from(lessons)
    .where(and(eq(lessons.unitId, unitId), eq(lessons.status, 'live')))
    // The order `loadPath` and `findNextLesson` use.
    .orderBy(asc(lessons.ordinal), asc(lessons.id));

  const [counted] = await db
    .select({ n: count() })
    .from(lessonVersions)
    .innerJoin(lessons, eq(lessons.id, lessonVersions.lessonId))
    .where(eq(lessons.unitId, unitId));

  const ids = live.map((l) => l.id);
  const newest = new Map<string, { id: string; version: number; payload: unknown }>();
  const titles = new Map<string, { bn?: string; en?: string }>();
  if (ids.length > 0) {
    // `lesson_versions_lesson_idx` (lesson_id, version DESC) serves this.
    const snaps = await db
      .select({
        id: lessonVersions.id,
        lessonId: lessonVersions.lessonId,
        version: lessonVersions.version,
        payload: lessonVersions.payload,
      })
      .from(lessonVersions)
      .where(inArray(lessonVersions.lessonId, ids))
      .orderBy(asc(lessonVersions.lessonId), desc(lessonVersions.version));
    for (const s of snaps) {
      if (!newest.has(s.lessonId)) newest.set(s.lessonId, s);
    }

    const tr = await db
      .select({ id: translations.entityId, locale: translations.locale, value: translations.value })
      .from(translations)
      .where(
        and(
          eq(translations.entityType, 'lesson'),
          inArray(translations.entityId, ids),
          eq(translations.field, 'title'),
          inArray(translations.locale, [...CONTENT_LOCALES]),
        ),
      );
    for (const t of tr) {
      const entry = titles.get(t.id) ?? {};
      if (t.locale === CONTENT_LOCALE.bn) entry.bn = t.value;
      else entry.en = t.value;
      titles.set(t.id, entry);
    }
  }

  const packLessons: PackLessonRow[] = [];
  for (const l of live) {
    const snap = newest.get(l.id);
    // A live lesson that was never published has no frozen content to ship.
    if (snap === undefined) continue;
    packLessons.push({
      lessonId: l.id,
      ordinal: l.ordinal,
      kind: l.kind,
      lessonVersionId: snap.id,
      version: snap.version,
      payload: snap.payload,
    });
  }
  return { unitId, lessons: packLessons, snapshotCount: counted?.n ?? 0, titles };
}

/**
 * Records that this learner was served the unit's pack, once: the first time wins and
 * a later download never moves it (AQ30, `24 §5` P131 (2), `0014`). An upsert on the
 * `unit_progress` primary key; a new row keeps every other column's default.
 */
export async function recordPackServed(
  db: Database,
  args: { readonly userId: string; readonly unitId: string; readonly at: string },
): Promise<void> {
  await db
    .insert(unitProgress)
    .values({ userId: args.userId, unitId: args.unitId, packFirstServedAt: args.at })
    .onConflictDoUpdate({
      target: [unitProgress.userId, unitProgress.unitId],
      set: {
        packFirstServedAt: sql`COALESCE(${unitProgress.packFirstServedAt}, excluded.pack_first_served_at)`,
      },
    });
}

/** What the server recorded that bounds when a lesson version was played offline. */
export interface OfflinePlayRecord {
  /** When this learner was first served the lesson's unit pack; null if never. */
  readonly packFirstServedAt: string | null;
  readonly versionPublishedAt: string;
}

/**
 * The records behind the engine's `offlinePlayFloor` for one lesson version (P131 (2)).
 * Primary-key reads only: the version, its lesson's unit, and the learner's row for
 * that unit. Null when the version is not this lesson's.
 */
export async function findOfflinePlayRecord(
  db: Database,
  args: { readonly userId: string; readonly lessonId: string; readonly lessonVersionId: string },
): Promise<OfflinePlayRecord | null> {
  const [row] = await db
    .select({
      packFirstServedAt: unitProgress.packFirstServedAt,
      versionPublishedAt: lessonVersions.publishedAt,
    })
    .from(lessonVersions)
    .innerJoin(lessons, eq(lessons.id, lessonVersions.lessonId))
    .leftJoin(
      unitProgress,
      and(eq(unitProgress.unitId, lessons.unitId), eq(unitProgress.userId, args.userId)),
    )
    .where(
      and(eq(lessonVersions.id, args.lessonVersionId), eq(lessonVersions.lessonId, args.lessonId)),
    )
    .limit(1);
  if (row === undefined) return null;
  return {
    packFirstServedAt: row.packFirstServedAt === null ? null : iso(row.packFirstServedAt),
    versionPublishedAt: iso(row.versionPublishedAt),
  };
}
