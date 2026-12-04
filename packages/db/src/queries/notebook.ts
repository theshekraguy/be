/**
 * The Notebook (খাতা) — ring 3. `03 RV-7`, `06 §7.6`, `05 §8.3`, T-047a (AQ36, P115).
 *
 * Notes are private (CLAUDE.md §10): every read and write here is scoped by `user_id`,
 * and a note or folder that is another learner's is indistinguishable from one that
 * does not exist.
 *
 * Nothing here decides which edit wins: the engine's `mergeNoteEdit` does, from the
 * note as read under the learner lock (`decide`). This file reads, locks and writes.
 *
 * **One write at a time per learner.** A note or folder write takes the learner lock
 * every reward takes (`lockLearner`), so two edits racing — or a note being filed
 * under a folder while that folder is deleted — are applied one after the other.
 */
import { and, asc, desc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { noteFolders, noteLinks, noteRevisions, notes } from '../schema/learning.js';
import { escapeLike } from './admin.js';
import { lockLearner, type Tx } from './completion.js';

const iso = (v: string): string => new Date(v).toISOString();

export interface NoteLinkRow {
  readonly entityType: string;
  readonly entityId: string;
}

export interface NoteRecord {
  readonly id: string;
  readonly folderId: string | null;
  readonly title: string | null;
  readonly bodyRich: Record<string, unknown>;
  readonly bodyPlain: string;
  readonly pinned: boolean;
  readonly links: readonly NoteLinkRow[];
  /** Field → ISO client time of the edit that set it (`0013`). */
  readonly fieldClocks: Readonly<Record<string, string>>;
  readonly clientUpdatedAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt: string | null;
}

/** A list or search row: no rich body, no links. */
export interface NoteSummaryRow {
  readonly id: string;
  readonly folderId: string | null;
  readonly title: string | null;
  readonly bodyPlain: string;
  readonly pinned: boolean;
  readonly clientUpdatedAt: string;
  readonly updatedAt: string;
}

export interface NoteCursor {
  readonly updatedAt: string;
  readonly id: string;
}

const noteColumns = {
  id: notes.id,
  userId: notes.userId,
  folderId: notes.folderId,
  title: notes.title,
  bodyRich: notes.bodyRich,
  bodyPlain: notes.bodyPlain,
  pinned: notes.pinned,
  fieldClocks: notes.fieldClocks,
  clientUpdatedAt: notes.clientUpdatedAt,
  createdAt: notes.createdAt,
  updatedAt: notes.updatedAt,
  deletedAt: notes.deletedAt,
};

interface NoteSelect {
  readonly id: string;
  readonly userId: string;
  readonly folderId: string | null;
  readonly title: string | null;
  readonly bodyRich: unknown;
  readonly bodyPlain: string;
  readonly pinned: boolean;
  readonly fieldClocks: unknown;
  readonly clientUpdatedAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt: string | null;
}

async function linksOf(db: Database | Tx, noteId: string): Promise<NoteLinkRow[]> {
  return db
    .select({ entityType: noteLinks.entityType, entityId: noteLinks.entityId })
    .from(noteLinks)
    .where(eq(noteLinks.noteId, noteId))
    .orderBy(asc(noteLinks.entityType), asc(noteLinks.entityId));
}

function toRecord(row: NoteSelect, links: readonly NoteLinkRow[]): NoteRecord {
  return {
    id: row.id,
    folderId: row.folderId,
    title: row.title,
    bodyRich: row.bodyRich as Record<string, unknown>,
    bodyPlain: row.bodyPlain,
    pinned: row.pinned,
    links,
    fieldClocks: row.fieldClocks as Record<string, string>,
    clientUpdatedAt: iso(row.clientUpdatedAt),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    deletedAt: row.deletedAt === null ? null : iso(row.deletedAt),
  };
}

/** One of the learner's notes, or null — missing, deleted and someone else's alike. */
export async function findNote(
  db: Database,
  userId: string,
  noteId: string,
): Promise<NoteRecord | null> {
  const [row] = await db
    .select(noteColumns)
    .from(notes)
    .where(and(eq(notes.id, noteId), eq(notes.userId, userId), isNull(notes.deletedAt)))
    .limit(1);
  if (row === undefined) return null;
  return toRecord(row, await linksOf(db, noteId));
}

/** What the engine decided the note now is. */
export interface NoteWrite {
  readonly title: string | null;
  readonly bodyRich: Record<string, unknown>;
  readonly bodyPlain: string;
  readonly folderId: string | null;
  readonly pinned: boolean;
  /** Null leaves the stored links as they are. */
  readonly links: readonly NoteLinkRow[] | null;
  readonly fieldClocks: Readonly<Record<string, string>>;
  readonly clientUpdatedAt: string;
  readonly deleted: boolean;
  /** False when no field changed and only `losingBody` is kept: `updated_at` stays, so
   *  a losing replay does not move the note to the top of the list. */
  readonly changed: boolean;
  /** A body that gave way to another device's edit (`05 §8.3`), kept as a revision. */
  readonly losingBody: Record<string, unknown> | null;
}

export interface WriteNoteArgs {
  readonly userId: string;
  readonly noteId: string;
  /** Server time, ISO: `updated_at`, and `deleted_at` when the note becomes deleted. */
  readonly now: string;
  /** The folder the edit files the note under, if it names one; checked here. */
  readonly folderId: string | null | undefined;
  /** A delete: a note the learner does not have is `not_found`, not created. */
  readonly mustExist: boolean;
  /**
   * The engine's decision, from the note as read under the lock — null when there is
   * none yet; a soft-deleted note IS passed, so a later edit can bring it back — and
   * whether `folderId` is one of the learner's folders. Returns null: nothing changes.
   */
  readonly decide: (current: NoteRecord | null, folderExists: boolean) => NoteWrite | null;
}

export type WriteNoteOutcome =
  | { readonly kind: 'not_found' }
  | { readonly kind: 'ok'; readonly note: NoteRecord; readonly revisionId: string | null };

/** Creates or edits one note in one transaction, under the learner lock. */
export async function writeNote(db: Database, args: WriteNoteArgs): Promise<WriteNoteOutcome> {
  const { userId, noteId, now } = args;
  return db.transaction(async (tx) => {
    await lockLearner(tx, userId);
    const [row] = await tx
      .select(noteColumns)
      .from(notes)
      .where(eq(notes.id, noteId))
      .for('update')
      .limit(1);
    if (row !== undefined && row.userId !== userId) return { kind: 'not_found' };
    if (row === undefined && args.mustExist) return { kind: 'not_found' };

    const current = row === undefined ? null : toRecord(row, await linksOf(tx, noteId));
    const folderExists =
      args.folderId === undefined || args.folderId === null
        ? false
        : await folderOwned(tx, userId, args.folderId);

    const write = args.decide(current, folderExists);
    if (write === null) {
      if (current === null) throw new Error('writeNote: a new note must be written');
      return { kind: 'ok', note: current, revisionId: null };
    }

    const deletedAt = write.deleted ? (row?.deletedAt ?? now) : null;
    const values = {
      folderId: write.folderId,
      title: write.title,
      bodyRich: write.bodyRich,
      bodyPlain: write.bodyPlain,
      pinned: write.pinned,
      fieldClocks: write.fieldClocks,
      clientUpdatedAt: write.clientUpdatedAt,
      deletedAt,
      ...(write.changed || row === undefined ? { updatedAt: now } : {}),
    };
    if (row === undefined) {
      const inserted = await tx
        .insert(notes)
        .values({ id: noteId, userId, createdAt: now, ...values })
        .onConflictDoNothing({ target: notes.id })
        .returning({ id: notes.id });
      // Another learner took the id between the read and the insert.
      if (inserted.length === 0) return { kind: 'not_found' };
    } else {
      await tx.update(notes).set(values).where(eq(notes.id, noteId));
    }

    if (write.links !== null) {
      await tx.delete(noteLinks).where(eq(noteLinks.noteId, noteId));
      if (write.links.length > 0) {
        await tx
          .insert(noteLinks)
          .values(
            write.links.map((l) => ({ noteId, entityType: l.entityType, entityId: l.entityId })),
          );
      }
    }

    const revisionId =
      write.losingBody === null ? null : await keepRevision(tx, noteId, write.losingBody, now);

    const [after] = await tx.select(noteColumns).from(notes).where(eq(notes.id, noteId));
    if (after === undefined) throw new Error('writeNote: note missing after write');
    return { kind: 'ok', note: toRecord(after, await linksOf(tx, noteId)), revisionId };
  });
}

/**
 * Keeps a body that lost (`05 §8.3`). The same body kept twice for one note — a
 * replay after the idempotency store forgot the key — returns the first row.
 */
async function keepRevision(
  tx: Tx,
  noteId: string,
  bodyRich: Record<string, unknown>,
  now: string,
): Promise<string> {
  const [existing] = await tx
    .select({ id: noteRevisions.id })
    .from(noteRevisions)
    .where(
      and(
        eq(noteRevisions.noteId, noteId),
        eq(noteRevisions.reason, 'sync_conflict'),
        sql`${noteRevisions.bodyRich} = ${JSON.stringify(bodyRich)}::jsonb`,
      ),
    )
    .limit(1);
  if (existing !== undefined) return existing.id;
  const [row] = await tx
    .insert(noteRevisions)
    .values({ noteId, bodyRich, reason: 'sync_conflict', createdAt: now })
    .returning({ id: noteRevisions.id });
  if (row === undefined) throw new Error('keepRevision: insert returned nothing');
  return row.id;
}

async function folderOwned(db: Database | Tx, userId: string, folderId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: noteFolders.id })
    .from(noteFolders)
    .where(and(eq(noteFolders.id, folderId), eq(noteFolders.userId, userId)))
    .limit(1);
  return row !== undefined;
}

const summaryColumns = {
  id: notes.id,
  folderId: notes.folderId,
  title: notes.title,
  bodyPlain: notes.bodyPlain,
  pinned: notes.pinned,
  clientUpdatedAt: notes.clientUpdatedAt,
  updatedAt: notes.updatedAt,
};

function afterCursor(after: NoteCursor | null) {
  return after === null
    ? sql`true`
    : or(
        lt(notes.updatedAt, after.updatedAt),
        and(eq(notes.updatedAt, after.updatedAt), lt(notes.id, after.id)),
      );
}

function toSummary(r: {
  id: string;
  folderId: string | null;
  title: string | null;
  bodyPlain: string;
  pinned: boolean;
  clientUpdatedAt: string;
  updatedAt: string;
}): NoteSummaryRow {
  return { ...r, clientUpdatedAt: iso(r.clientUpdatedAt), updatedAt: iso(r.updatedAt) };
}

/**
 * The learner's notes, newest-updated first (`notes_user_idx`). `folderId` narrows to
 * one folder; keyset on `(updated_at, id)`.
 */
export async function listNotes(
  db: Database,
  args: {
    readonly userId: string;
    readonly folderId?: string | undefined;
    readonly limit: number;
    readonly after: NoteCursor | null;
  },
): Promise<NoteSummaryRow[]> {
  const rows = await db
    .select(summaryColumns)
    .from(notes)
    .where(
      and(
        eq(notes.userId, args.userId),
        isNull(notes.deletedAt),
        args.folderId === undefined ? sql`true` : eq(notes.folderId, args.folderId),
        afterCursor(args.after),
      ),
    )
    .orderBy(desc(notes.updatedAt), desc(notes.id))
    .limit(args.limit);
  return rows.map(toSummary);
}

/**
 * Full-text search over the learner's own notes (`06 §16` "Note search"). A note
 * matches on whole words through `search_tsv` (`websearch_to_tsquery`, the `simple`
 * config the column is built with, so Bangla and English alike), or on a fragment of
 * its title or body through `ILIKE` (`notes_plain_trgm`), which is what finds "বাংলা"
 * inside "বাংলায়". Newest-updated first, keyset like `listNotes` (P116).
 */
export async function searchNotes(
  db: Database,
  args: {
    readonly userId: string;
    readonly q: string;
    readonly limit: number;
    readonly after: NoteCursor | null;
  },
): Promise<NoteSummaryRow[]> {
  const pattern = `%${escapeLike(args.q)}%`;
  const rows = await db
    .select(summaryColumns)
    .from(notes)
    .where(
      and(
        eq(notes.userId, args.userId),
        isNull(notes.deletedAt),
        or(
          sql`${notes.searchTsv} @@ websearch_to_tsquery('simple', ${args.q})`,
          sql`${notes.bodyPlain} ILIKE ${pattern}`,
          sql`coalesce(${notes.title}, '') ILIKE ${pattern}`,
        ),
        afterCursor(args.after),
      ),
    )
    .orderBy(desc(notes.updatedAt), desc(notes.id))
    .limit(args.limit);
  return rows.map(toSummary);
}

export interface NoteRevisionRow {
  readonly id: string;
  readonly bodyRich: Record<string, unknown>;
  readonly reason: string;
  readonly createdAt: string;
}

export interface NoteRevisionCursor {
  readonly createdAt: string;
  readonly id: string;
}

/**
 * The bodies kept for one of the learner's (undeleted) notes, newest first; null when
 * the note is not theirs to read.
 */
export async function listNoteRevisions(
  db: Database,
  args: {
    readonly userId: string;
    readonly noteId: string;
    readonly limit: number;
    readonly after: NoteRevisionCursor | null;
  },
): Promise<NoteRevisionRow[] | null> {
  const [owned] = await db
    .select({ id: notes.id })
    .from(notes)
    .where(and(eq(notes.id, args.noteId), eq(notes.userId, args.userId), isNull(notes.deletedAt)))
    .limit(1);
  if (owned === undefined) return null;
  const rows = await db
    .select({
      id: noteRevisions.id,
      bodyRich: noteRevisions.bodyRich,
      reason: noteRevisions.reason,
      createdAt: noteRevisions.createdAt,
    })
    .from(noteRevisions)
    .where(
      and(
        eq(noteRevisions.noteId, args.noteId),
        args.after === null
          ? sql`true`
          : or(
              lt(noteRevisions.createdAt, args.after.createdAt),
              and(
                eq(noteRevisions.createdAt, args.after.createdAt),
                lt(noteRevisions.id, args.after.id),
              ),
            ),
      ),
    )
    .orderBy(desc(noteRevisions.createdAt), desc(noteRevisions.id))
    .limit(args.limit);
  return rows.map((r) => ({
    id: r.id,
    bodyRich: r.bodyRich as Record<string, unknown>,
    reason: r.reason,
    createdAt: iso(r.createdAt),
  }));
}

export interface NoteFolderRow {
  readonly id: string;
  readonly name: string;
  readonly ordinal: number;
  readonly createdAt: string;
}

const folderColumns = {
  id: noteFolders.id,
  name: noteFolders.name,
  ordinal: noteFolders.ordinal,
  createdAt: noteFolders.createdAt,
};

/** Every folder the learner has, by `ordinal`, then age. */
export async function listNoteFolders(db: Database, userId: string): Promise<NoteFolderRow[]> {
  const rows = await db
    .select(folderColumns)
    .from(noteFolders)
    .where(eq(noteFolders.userId, userId))
    .orderBy(asc(noteFolders.ordinal), asc(noteFolders.createdAt), asc(noteFolders.id));
  return rows.map((r) => ({ ...r, createdAt: iso(r.createdAt) }));
}

/**
 * Creates the folder under the device's id, or renames / reorders it; null when the id
 * is another learner's. `ordinal` undefined keeps the stored order (0 for a new one).
 * No clock: two renames apply in the order they arrive (P116).
 */
export async function upsertNoteFolder(
  db: Database,
  args: {
    readonly userId: string;
    readonly folderId: string;
    readonly name: string;
    readonly ordinal: number | undefined;
    readonly now: string;
  },
): Promise<NoteFolderRow | null> {
  return db.transaction(async (tx) => {
    await lockLearner(tx, args.userId);
    const [row] = await tx
      .select({ userId: noteFolders.userId })
      .from(noteFolders)
      .where(eq(noteFolders.id, args.folderId))
      .for('update')
      .limit(1);
    if (row !== undefined && row.userId !== args.userId) return null;
    if (row === undefined) {
      const inserted = await tx
        .insert(noteFolders)
        .values({
          id: args.folderId,
          userId: args.userId,
          name: args.name,
          ordinal: args.ordinal ?? 0,
          createdAt: args.now,
        })
        .onConflictDoNothing({ target: noteFolders.id })
        .returning(folderColumns);
      const created = inserted[0];
      return created === undefined ? null : { ...created, createdAt: iso(created.createdAt) };
    }
    const [updated] = await tx
      .update(noteFolders)
      .set(
        args.ordinal === undefined
          ? { name: args.name }
          : { name: args.name, ordinal: args.ordinal },
      )
      .where(eq(noteFolders.id, args.folderId))
      .returning(folderColumns);
    if (updated === undefined) throw new Error('upsertNoteFolder: folder missing after update');
    return { ...updated, createdAt: iso(updated.createdAt) };
  });
}

/**
 * Deletes one of the learner's folders; its notes fall back to no folder through
 * `notes.folder_id … ON DELETE SET NULL` (`06 §7.6`). False when it is not theirs.
 */
export async function deleteNoteFolder(
  db: Database,
  args: { readonly userId: string; readonly folderId: string },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lockLearner(tx, args.userId);
    const deleted = await tx
      .delete(noteFolders)
      .where(and(eq(noteFolders.id, args.folderId), eq(noteFolders.userId, args.userId)))
      .returning({ id: noteFolders.id });
    return deleted.length > 0;
  });
}
