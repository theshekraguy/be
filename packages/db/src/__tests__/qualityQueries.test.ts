import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { listQualityItems, type QualityThresholds } from '../queries/quality.js';
import { SEED_IDS, seedMvp } from '../seed/mvp.js';
import { seedReviewExercise } from '../seed/review.js';
import { seedLiveLesson, setExerciseTelemetry } from '../seed/session.js';

/** Content-quality reads against a REAL Postgres; skips loudly without one. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('qualityQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

/**
 * Not the product constants: the query must use the thresholds it is given, so a
 * hardcoded `50` / `0.95` would fail this file. The API test passes `CONTENT_QUALITY`.
 */
const T: QualityThresholds = {
  minAttempts: 10,
  tooEasyAbove: 0.9,
  tooHardBelow: 0.2,
  minDiscrimination: 0.4,
};

/** attempts desc, then id desc — the list's total order. */
function byQualityOrder(
  a: { attempts: number; id: string },
  b: { attempts: number; id: string },
): number {
  if (a.attempts !== b.attempts) return b.attempts - a.attempts;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

describeDb('quality queries', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  it('lists live flagged exercises most-attempts first, filters, and pages without overlap', async () => {
    const lesson = await seedLiveLesson(db, { unitId: SEED_IDS.unit, exerciseCount: 1 });
    const withLesson = lesson.exerciseIds[0] as string;
    await setExerciseTelemetry(db, withLesson, {
      attemptsCount: 30,
      correctRate: 0.99,
      irtDiscrimination: 0.9,
      medianElapsedMs: 1000,
    });

    const planted: { id: string; attempts: number; lessonId: string | null }[] = [
      { id: withLesson, attempts: 30, lessonId: lesson.lessonId },
    ];
    const add = async (
      attempts: number,
      correctRate: number | null,
      irtDiscrimination: number | null,
      medianElapsedMs: number | null,
      status?: 'draft',
    ): Promise<string> => {
      const id = await seedReviewExercise(db, {
        type: 'mcq_text',
        status: status ?? 'live',
      });
      await setExerciseTelemetry(db, id, {
        attemptsCount: attempts,
        correctRate,
        irtDiscrimination,
        medianElapsedMs,
      });
      return id;
    };

    const tie = await add(30, 0.99, 0.1, 4000);
    const hard = await add(25, 0.1, 0.9, 2000);
    const nondisc = await add(20, 0.5, 0.1, 3000);
    const nullRate = await add(18, null, 0.1, null);
    const nullDisc = await add(16, 0.99, null, 700);
    const bare = await add(12, 0.1, 0.9, null);
    const atMin = await add(T.minAttempts, 0.1, 0.9, null);
    const under = await add(T.minAttempts - 1, 0.01, 0.01, 500);
    const draft = await add(40, 0.01, 0.01, 600, 'draft');
    const healthy = await add(15, 0.5, 0.9, 800);

    planted.push(
      { id: tie, attempts: 30, lessonId: null },
      { id: hard, attempts: 25, lessonId: null },
      { id: nondisc, attempts: 20, lessonId: null },
      { id: nullRate, attempts: 18, lessonId: null },
      { id: nullDisc, attempts: 16, lessonId: null },
      { id: bare, attempts: 12, lessonId: null },
      { id: atMin, attempts: T.minAttempts, lessonId: null },
    );
    const expected = [...planted].sort(byQualityOrder).map((r) => r.id);
    const excluded = new Set([under, draft, healthy]);
    /** Other suites share this database, so the list may hold their rows too. */
    const oursIn = (rows: readonly { exerciseId: string }[], ids: readonly string[]): string[] => {
      const want = new Set(ids);
      return rows.filter((r) => want.has(r.exerciseId)).map((r) => r.exerciseId);
    };

    const all = await listQualityItems(db, { limit: 500, after: null, thresholds: T });
    expect(all.length).toBeLessThan(500);
    expect(oursIn(all, expected)).toEqual(expected);
    expect(all.some((r) => excluded.has(r.exerciseId))).toBe(false);

    const shown = all.find((r) => r.exerciseId === withLesson);
    expect(shown).toMatchObject({
      lessonId: lesson.lessonId,
      type: 'mcq_text',
      attempts: 30,
      medianElapsedMs: 1000,
    });
    expect(shown?.correctRate).toBeCloseTo(0.99, 2);
    expect(all.find((r) => r.exerciseId === bare)?.lessonId).toBeNull();
    expect(all.find((r) => r.exerciseId === nullRate)?.correctRate).toBeNull();

    const easyIds = [withLesson, tie, nullDisc];
    const easy = await listQualityItems(db, {
      limit: 500,
      after: null,
      flag: 'too_easy',
      thresholds: T,
    });
    expect(oursIn(easy, easyIds)).toEqual(
      planted
        .filter((r) => easyIds.includes(r.id))
        .sort(byQualityOrder)
        .map((r) => r.id),
    );
    expect(easy.some((r) => r.exerciseId === hard || r.exerciseId === nondisc)).toBe(false);

    const hardIds = [hard, bare, atMin];
    const hardRows = await listQualityItems(db, {
      limit: 500,
      after: null,
      flag: 'too_hard',
      thresholds: T,
    });
    expect(oursIn(hardRows, hardIds)).toEqual(
      planted
        .filter((r) => hardIds.includes(r.id))
        .sort(byQualityOrder)
        .map((r) => r.id),
    );
    expect(hardRows.some((r) => r.exerciseId === withLesson || r.exerciseId === nullRate)).toBe(
      false,
    );

    const discIds = [tie, nondisc, nullRate];
    const disc = await listQualityItems(db, {
      limit: 500,
      after: null,
      flag: 'non_discriminating',
      thresholds: T,
    });
    expect(oursIn(disc, discIds)).toEqual(
      planted
        .filter((r) => discIds.includes(r.id))
        .sort(byQualityOrder)
        .map((r) => r.id),
    );
    expect(disc.some((r) => r.exerciseId === withLesson || r.exerciseId === hard)).toBe(false);

    // Keyset: the row after the first is the second, and a walk does not repeat.
    const first = all[0];
    expect(first).toBeDefined();
    const next = await listQualityItems(db, {
      limit: 1,
      after: { attempts: first?.attempts ?? 0, id: first?.exerciseId ?? '' },
      thresholds: T,
    });
    expect(next[0]?.exerciseId).toBe(all[1]?.exerciseId);

    const seen: string[] = [];
    let after: { attempts: number; id: string } | null = null;
    for (let page = 0; page < 300; page += 1) {
      const rows = await listQualityItems(db, { limit: 2, after, thresholds: T });
      if (rows.length === 0) break;
      for (const row of rows) seen.push(row.exerciseId);
      const last = rows[rows.length - 1];
      if (last === undefined || rows.length < 2) break;
      after = { attempts: last.attempts, id: last.exerciseId };
    }
    expect(seen).toEqual(all.map((r) => r.exerciseId));
    expect(new Set(seen).size).toBe(seen.length);
  });
});
