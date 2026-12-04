/**
 * Where the Notebook lives on the device (T-047b, I2). Two implementations of one small
 * interface, like `offline/outboxStore.ts`: SQLite on the phone, a Map for tests.
 * `sync.ts` decides; this only stores.
 *
 * Search on the device is a substring match on the title and the plain text, every
 * word of the query required (`24 §5` P128) — the same fragments the server's `ILIKE`
 * half finds (P116), with no FTS index: a learner's notebook is a few hundred rows.
 */
import { and, asc, desc, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { OfflineDb } from '../offline/db/client';
import { notebookFolders, notebookNotes } from '../offline/db/schema';

export type LocalNote = typeof notebookNotes.$inferSelect;
export type LocalFolder = typeof notebookFolders.$inferSelect;

/** A list row: the note without its rich body. */
export type LocalNoteSummary = Omit<LocalNote, 'bodyRich'>;

/** `undefined` lists every note; `null` the notes in no folder. */
export type FolderFilter = string | null | undefined;

export interface NotebookStore {
  /** Notes not deleted on this device, newest first. */
  list(folder: FolderFilter): Promise<LocalNoteSummary[]>;
  /** Notes whose title or text holds every term, newest first. */
  search(terms: readonly string[]): Promise<LocalNoteSummary[]>;
  /** Deleted ones too: the editor and the catch-up need to see them. */
  get(id: string): Promise<LocalNote | null>;
  /** Every note's id and clock, deleted ones too — for the catch-up. */
  clocks(): Promise<{ readonly id: string; readonly clientUpdatedAt: string }[]>;
  put(note: LocalNote): Promise<void>;
  remove(ids: readonly string[]): Promise<void>;
  folders(): Promise<LocalFolder[]>;
  putFolder(folder: LocalFolder): Promise<void>;
  removeFolders(ids: readonly string[]): Promise<void>;
  /** Files every note in this folder under no folder, as the server's `SET NULL` does. */
  unfile(folderId: string): Promise<void>;
}

/** The query's words: split on whitespace, lower-cased, empty ones dropped. */
export function searchTerms(query: string): string[] {
  return query
    .trim()
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

/** A term as a `LIKE` pattern: `%`, `_` and the escape itself matched literally. */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

const SUMMARY = {
  id: notebookNotes.id,
  folderId: notebookNotes.folderId,
  title: notebookNotes.title,
  bodyPlain: notebookNotes.bodyPlain,
  clientUpdatedAt: notebookNotes.clientUpdatedAt,
  sortAt: notebookNotes.sortAt,
  deleted: notebookNotes.deleted,
};

export function sqliteNotebookStore(db: () => Promise<OfflineDb>): NotebookStore {
  const live = eq(notebookNotes.deleted, false);
  return {
    async list(folder) {
      const where =
        folder === undefined
          ? live
          : folder === null
            ? and(live, isNull(notebookNotes.folderId))
            : and(live, eq(notebookNotes.folderId, folder));
      return (await db())
        .select(SUMMARY)
        .from(notebookNotes)
        .where(where)
        .orderBy(desc(notebookNotes.sortAt), desc(notebookNotes.id));
    },
    async search(terms) {
      // SQLite's LIKE folds ASCII case only; Bangla has no case to fold.
      const conditions: SQL[] = terms.map((term) => {
        const pattern = likePattern(term);
        return or(
          sql`${notebookNotes.title} LIKE ${pattern} ESCAPE '\\'`,
          sql`${notebookNotes.bodyPlain} LIKE ${pattern} ESCAPE '\\'`,
        ) as SQL;
      });
      return (await db())
        .select(SUMMARY)
        .from(notebookNotes)
        .where(and(live, ...conditions))
        .orderBy(desc(notebookNotes.sortAt), desc(notebookNotes.id));
    },
    async get(id) {
      const rows = await (
        await db()
      )
        .select()
        .from(notebookNotes)
        .where(eq(notebookNotes.id, id))
        .limit(1);
      return rows[0] ?? null;
    },
    async clocks() {
      return (await db())
        .select({ id: notebookNotes.id, clientUpdatedAt: notebookNotes.clientUpdatedAt })
        .from(notebookNotes);
    },
    async put(note) {
      await (
        await db()
      )
        .insert(notebookNotes)
        .values(note)
        .onConflictDoUpdate({
          target: notebookNotes.id,
          set: {
            folderId: note.folderId,
            title: note.title,
            bodyRich: note.bodyRich,
            bodyPlain: note.bodyPlain,
            clientUpdatedAt: note.clientUpdatedAt,
            sortAt: note.sortAt,
            deleted: note.deleted,
          },
        });
    },
    async remove(ids) {
      if (ids.length === 0) return;
      await (await db()).delete(notebookNotes).where(inArray(notebookNotes.id, [...ids]));
    },
    async folders() {
      return (await db())
        .select()
        .from(notebookFolders)
        .orderBy(
          asc(notebookFolders.ordinal),
          asc(notebookFolders.createdAt),
          asc(notebookFolders.id),
        );
    },
    async putFolder(folder) {
      await (
        await db()
      )
        .insert(notebookFolders)
        .values(folder)
        .onConflictDoUpdate({
          target: notebookFolders.id,
          set: { name: folder.name, ordinal: folder.ordinal, createdAt: folder.createdAt },
        });
    },
    async removeFolders(ids) {
      if (ids.length === 0) return;
      await (await db()).delete(notebookFolders).where(inArray(notebookFolders.id, [...ids]));
    },
    async unfile(folderId) {
      await (
        await db()
      )
        .update(notebookNotes)
        .set({ folderId: null })
        .where(eq(notebookNotes.folderId, folderId));
    },
  };
}

function newestFirst(a: LocalNoteSummary, b: LocalNoteSummary): number {
  return b.sortAt - a.sortAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

function summary(note: LocalNote): LocalNoteSummary {
  return {
    id: note.id,
    folderId: note.folderId,
    title: note.title,
    bodyPlain: note.bodyPlain,
    clientUpdatedAt: note.clientUpdatedAt,
    sortAt: note.sortAt,
    deleted: note.deleted,
  };
}

/** The same contract over Maps — for tests, and the SQLite version's reference. */
export function memoryNotebookStore(): NotebookStore {
  const notes = new Map<string, LocalNote>();
  const folders = new Map<string, LocalFolder>();
  const liveNotes = (): LocalNote[] => [...notes.values()].filter((n) => !n.deleted);
  return {
    list: async (folder) =>
      liveNotes()
        .filter((n) => folder === undefined || n.folderId === folder)
        .map(summary)
        .sort(newestFirst),
    search: async (terms) =>
      liveNotes()
        .filter((n) =>
          terms.every((term) => {
            const t = term.toLocaleLowerCase();
            return (
              (n.title ?? '').toLocaleLowerCase().includes(t) ||
              n.bodyPlain.toLocaleLowerCase().includes(t)
            );
          }),
        )
        .map(summary)
        .sort(newestFirst),
    get: async (id) => notes.get(id) ?? null,
    clocks: async () =>
      [...notes.values()].map((n) => ({ id: n.id, clientUpdatedAt: n.clientUpdatedAt })),
    put: async (note) => {
      notes.set(note.id, { ...note });
    },
    remove: async (ids) => {
      for (const id of ids) notes.delete(id);
    },
    folders: async () =>
      [...folders.values()].sort(
        (a, b) =>
          a.ordinal - b.ordinal ||
          a.createdAt - b.createdAt ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      ),
    putFolder: async (folder) => {
      folders.set(folder.id, { ...folder });
    },
    removeFolders: async (ids) => {
      for (const id of ids) folders.delete(id);
    },
    unfile: async (folderId) => {
      for (const [id, n] of notes)
        if (n.folderId === folderId) notes.set(id, { ...n, folderId: null });
    },
  };
}
