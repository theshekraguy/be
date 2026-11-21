/**
 * The unit map, read side — ring 3. `GET /v1/learn/path` (`03 PA-1`, AQ15).
 *
 * Three queries, never N+1 (`06 §2`): live units and lessons in teaching order with the
 * learner's completion counts, then every title for them in one `translations` read.
 */
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Database } from '../client.js';
import { lessons, units } from '../schema/curriculum.js';
import { lessonProgress } from '../schema/learning.js';
import { translations } from '../schema/translations.js';
import { CONTENT_LOCALE, CONTENT_LOCALES } from '../contentLocale.js';

export interface PathLessonRow {
  readonly id: string;
  readonly ordinal: number;
  readonly kind: string;
  readonly estimatedMinutes: number;
  readonly timesCompleted: number;
}

export interface PathUnitRow {
  readonly id: string;
  readonly ordinal: number;
  readonly cefr: string;
  readonly icon: string | null;
  readonly colorToken: string | null;
  readonly lessons: PathLessonRow[];
}

export type Titles = ReadonlyMap<string, { bn?: string; en?: string }>;

export async function loadPath(
  db: Database,
  userId: string,
): Promise<{ units: PathUnitRow[]; titles: Titles }> {
  const rows = await db
    .select({
      unitId: units.id,
      unitOrdinal: units.ordinal,
      cefr: units.cefr,
      icon: units.icon,
      colorToken: units.colorToken,
      lessonId: lessons.id,
      lessonOrdinal: lessons.ordinal,
      kind: lessons.kind,
      estimatedMinutes: lessons.estimatedMinutes,
      timesCompleted: lessonProgress.timesCompleted,
    })
    .from(units)
    .innerJoin(lessons, and(eq(lessons.unitId, units.id), eq(lessons.status, 'live')))
    .leftJoin(
      lessonProgress,
      and(eq(lessonProgress.lessonId, lessons.id), eq(lessonProgress.userId, userId)),
    )
    .where(eq(units.status, 'live'))
    // The order `findNextLesson` uses, so the path's `current` is the home screen's next lesson.
    .orderBy(asc(units.ordinal), asc(units.id), asc(lessons.ordinal), asc(lessons.id));

  const byUnit = new Map<string, PathUnitRow>();
  for (const r of rows) {
    let unit = byUnit.get(r.unitId);
    if (unit === undefined) {
      unit = {
        id: r.unitId,
        ordinal: r.unitOrdinal,
        cefr: r.cefr,
        icon: r.icon,
        colorToken: r.colorToken,
        lessons: [],
      };
      byUnit.set(r.unitId, unit);
    }
    unit.lessons.push({
      id: r.lessonId,
      ordinal: r.lessonOrdinal,
      kind: r.kind,
      estimatedMinutes: r.estimatedMinutes,
      timesCompleted: r.timesCompleted ?? 0,
    });
  }

  const ids = [...byUnit.keys(), ...rows.map((r) => r.lessonId)];
  const titles = new Map<string, { bn?: string; en?: string }>();
  if (ids.length > 0) {
    const tr = await db
      .select({ id: translations.entityId, locale: translations.locale, value: translations.value })
      .from(translations)
      .where(
        and(
          inArray(translations.entityType, ['unit', 'lesson']),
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
  return { units: [...byUnit.values()], titles };
}
