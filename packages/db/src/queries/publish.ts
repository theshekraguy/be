/**
 * Publishing a lesson — `09 §8`, `06 §3` `lesson_versions`, AQ24. Ring 3.
 *
 * A lesson that goes live gets an IMMUTABLE snapshot: the exercises a learner will be
 * served and the words it teaches, frozen with a checksum, and `lessons.current_version`
 * moves to it. A learner's progress points at a version, so editing content later never
 * rewrites what they actually saw. Snapshots are only ever appended; a rollback is
 * re-publishing old content as a NEW version (`09 §8`).
 */
import { createHash } from 'node:crypto';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import type { Tx } from './completion.js';
import { exercises, lessonVersions, lessonWords, lessons } from '../schema/curriculum.js';
import { lessonSessions } from '../schema/learning.js';

/** JSON with object keys sorted at every depth, so equal content hashes equally. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * The next version number: one past the newest snapshot — or past `current_version`
 * when learners already have sessions recorded at it without a snapshot (lessons that
 * were live before publishing existed), so no history is relabelled.
 */
export function nextLessonVersion(
  newestSnapshot: number | null,
  currentVersion: number,
  sessionsAtCurrent: boolean,
): number {
  const floor = Math.max(newestSnapshot ?? 0, sessionsAtCurrent ? currentVersion : 0);
  return floor + 1;
}

/**
 * Freezes the lesson as it will be served, and points the lesson at the new version.
 * `actorId` is null only for a development fixture, which has no human publisher
 * (`published_by` is nullable).
 */
export async function publishLessonVersion(
  tx: Tx,
  a: { readonly lessonId: string; readonly actorId: string | null },
): Promise<number> {
  const [lesson] = await tx
    .select({
      id: lessons.id,
      unitId: lessons.unitId,
      slug: lessons.slug,
      ordinal: lessons.ordinal,
      kind: lessons.kind,
      currentVersion: lessons.currentVersion,
    })
    .from(lessons)
    .where(eq(lessons.id, a.lessonId));
  if (lesson === undefined) throw new Error(`lesson ${a.lessonId} vanished inside its own lock`);

  const items = await tx
    .select({
      id: exercises.id,
      type: exercises.type,
      ordinal: exercises.ordinal,
      payload: exercises.payload,
      answerKey: exercises.answerKey,
      wordId: exercises.wordId,
      senseId: exercises.senseId,
      skillId: exercises.skillId,
    })
    .from(exercises)
    .where(and(eq(exercises.lessonId, a.lessonId), eq(exercises.status, 'live')))
    .orderBy(asc(exercises.ordinal), asc(exercises.id));
  const words = await tx
    .select({ wordId: lessonWords.wordId, senseId: lessonWords.senseId, role: lessonWords.role })
    .from(lessonWords)
    .where(eq(lessonWords.lessonId, a.lessonId))
    .orderBy(asc(lessonWords.wordId), asc(lessonWords.senseId));

  const [newest] = await tx
    .select({ version: lessonVersions.version })
    .from(lessonVersions)
    .where(eq(lessonVersions.lessonId, a.lessonId))
    .orderBy(desc(lessonVersions.version))
    .limit(1);
  const [atCurrent] = await tx
    .select({ id: lessonSessions.id })
    .from(lessonSessions)
    .where(
      and(
        eq(lessonSessions.lessonId, a.lessonId),
        eq(lessonSessions.lessonVersion, lesson.currentVersion),
      ),
    )
    .limit(1);
  const version = nextLessonVersion(
    newest?.version ?? null,
    lesson.currentVersion,
    atCurrent !== undefined,
  );

  const payload = { lesson: { ...lesson, version }, exercises: items, words };
  const checksum = createHash('sha256').update(canonicalJson(payload), 'utf8').digest();
  await tx.insert(lessonVersions).values({
    lessonId: a.lessonId,
    version,
    payload,
    checksum,
    publishedBy: a.actorId,
  });
  await tx
    .update(lessons)
    .set({ currentVersion: version, updatedAt: sql`now()` })
    .where(eq(lessons.id, a.lessonId));
  return version;
}

/** The lesson's published snapshots, newest first — for support views and tests. */
export async function listLessonVersions(
  db: Database,
  lessonId: string,
): Promise<
  { version: number; exerciseCount: number; checksumHex: string; currentVersion: number }[]
> {
  const [lesson] = await db
    .select({ currentVersion: lessons.currentVersion })
    .from(lessons)
    .where(eq(lessons.id, lessonId));
  const rows = await db
    .select({
      version: lessonVersions.version,
      payload: lessonVersions.payload,
      checksum: lessonVersions.checksum,
    })
    .from(lessonVersions)
    .where(eq(lessonVersions.lessonId, lessonId))
    .orderBy(desc(lessonVersions.version));
  return rows.map((r) => ({
    version: r.version,
    exerciseCount: ((r.payload as { exercises?: unknown[] }).exercises ?? []).length,
    checksumHex: Buffer.from(r.checksum).toString('hex'),
    currentVersion: lesson?.currentVersion ?? 0,
  }));
}
