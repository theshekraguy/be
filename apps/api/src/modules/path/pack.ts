/**
 * Building a lesson pack's bytes — pure (no I/O, no clock), so the hash and the id can
 * be tested without a database. `05 §8.4`, `24 §5` P96.
 *
 * Identity: the body is canonical JSON (keys sorted, no whitespace), so the same content
 * always produces the same bytes, the same `sha256` and the same `packId`. That is what
 * lets `/packs/{packId}` be checked against today's content without a table.
 */
import { createHash } from 'node:crypto';
import { canonicalJson, type PackLessonRow, type UnitPackRows } from '@boro/db';
import { LessonPackContent, type LocalisedText } from '@boro/schemas';
import { answerLengthOf, withGapLength } from '../learn/gapLength.js';

export interface BuiltPack {
  readonly packId: string;
  /** Hex SHA-256 of `body`'s UTF-8 bytes. */
  readonly sha256: string;
  /** The exact bytes to serve. */
  readonly body: string;
  readonly sizeBytes: number;
  readonly version: number;
  readonly lessonIds: string[];
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * A UUID derived from a hex digest: its first 32 hex digits, with the RFC 9562 version
 * nibble set to 5 (name-based) and the variant bits set to `10`. Stable for a digest,
 * and a valid UUID for `Uuid`.
 */
export function packIdFromDigest(hex: string): string {
  if (!/^[a-f0-9]{32,}$/.test(hex)) throw new Error('packIdFromDigest needs ≥ 32 hex digits');
  const d = hex.slice(0, 32).split('');
  d[12] = '5';
  // Variant `10xx`: keep the low two bits of the nibble, set the top two to 1 0.
  d[16] = ((parseInt(d[16] ?? '0', 16) & 0x3) | 0x8).toString(16);
  const s = d.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

/** What `publishLessonVersion` froze (`packages/db` `queries/publish.ts`). */
interface Snapshot {
  readonly exercises?: readonly SnapshotExercise[];
}
interface SnapshotExercise {
  readonly id: string;
  readonly type: string;
  readonly ordinal: number;
  readonly payload: unknown;
  readonly answerKey: unknown;
  readonly wordId: string | null;
  readonly senseId: string | null;
  readonly skillId: string | null;
}

function toLesson(row: PackLessonRow, title: LocalisedText | null): unknown {
  const snap = (row.payload ?? {}) as Snapshot;
  return {
    lessonId: row.lessonId,
    lessonVersionId: row.lessonVersionId,
    version: row.version,
    ordinal: row.ordinal,
    kind: row.kind,
    title,
    items: (snap.exercises ?? []).map((e) => ({
      itemId: e.id,
      ordinal: e.ordinal,
      // The learner's copy of the exercise, built exactly as a session's queue item is.
      exercise: withGapLength(
        { ...(e.payload as Record<string, unknown>), id: e.id, type: e.type },
        answerLengthOf(e.answerKey),
      ),
      answerKey: e.answerKey,
      wordId: e.wordId,
      senseId: e.senseId,
      skillId: e.skillId,
    })),
  };
}

const PackCore = LessonPackContent.omit({ packId: true });

/**
 * The pack for a unit, or null when it has no published live lesson. Throws if a
 * snapshot does not parse — that is our content bug, never the caller's.
 */
export function buildPack(rows: UnitPackRows): BuiltPack | null {
  if (rows.lessons.length === 0) return null;
  const title = (id: string): LocalisedText | null => {
    const t = rows.titles.get(id);
    return t?.bn !== undefined && t.en !== undefined ? { bn: t.bn, en: t.en } : null;
  };
  // `snapshotCount` ≥ the number of lessons here, each of which has a snapshot, so ≥ 1.
  const core = PackCore.parse({
    unitId: rows.unitId,
    version: rows.snapshotCount,
    lessons: rows.lessons.map((l) => toLesson(l, title(l.lessonId))),
  });
  // The id cannot hash itself, so it comes from the content without it; `sha256` is
  // then the digest of the full body, id included.
  const packId = packIdFromDigest(sha256Hex(canonicalJson(core)));
  const body = canonicalJson({ ...core, packId });
  return {
    packId,
    sha256: sha256Hex(body),
    body,
    sizeBytes: Buffer.byteLength(body, 'utf8'),
    version: core.version,
    lessonIds: core.lessons.map((l) => l.lessonId),
  };
}
