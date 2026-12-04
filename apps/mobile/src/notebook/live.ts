/**
 * The Notebook's real dependencies — the SQLite, outbox and network adapters `sync.ts`
 * takes as arguments, like `offline/outboxSync.ts` is for the outbox. Screens call
 * these; tests call `sync.ts` with fakes.
 */
import { randomUUID } from 'expo-crypto';
import { getNote, getNoteFolders, getNotes, searchNotes } from '../api/client';
import { apiConfig } from '../api/config';
import { offlineDb } from '../offline/db/client';
import { queueOffline, syncOutbox, unappliedOutboxRows } from '../offline/outboxSync';
import { sqliteNotebookStore } from './store';
import { pendingIdsOf, type NotebookDeps, type NotebookRemote } from './sync';

export const notebookStore = sqliteNotebookStore(offlineDb);

export function notebookDeps(): NotebookDeps {
  return {
    store: notebookStore,
    queue: async (op, payload) => {
      // The learner's offset at the moment of the write (CLAUDE.md §5).
      await queueOffline(op, payload, -new Date().getTimezoneOffset());
    },
    kick: () => {
      // A failed send stays queued; the sync loop retries it (`05 §8.2`).
      syncOutbox().catch(() => undefined);
    },
    now: () => Date.now(),
    newId: () => randomUUID(),
  };
}

export function notebookRemote(): NotebookRemote {
  const cfg = apiConfig();
  return {
    listNotes: (cursor, limit) => getNotes(cfg, cursor, limit),
    getNote: (id) => getNote(cfg, id),
    listFolders: () => getNoteFolders(cfg),
    searchNotes: (q) => searchNotes(cfg, q),
    pendingIds: async () => pendingIdsOf(await unappliedOutboxRows()),
  };
}

/** Query keys: everything under `NOTEBOOK_KEY` reads the device's copy. */
export const NOTEBOOK_KEY = ['notebook'] as const;
export const notebookListKey = (folder: string | null | undefined) =>
  [...NOTEBOOK_KEY, 'list', folder === undefined ? 'all' : (folder ?? 'none')] as const;
export const NOTEBOOK_FOLDERS_KEY = [...NOTEBOOK_KEY, 'folders'] as const;
export const notebookSearchKey = (q: string) => [...NOTEBOOK_KEY, 'search', q] as const;
/** The catch-up with the server; not under `NOTEBOOK_KEY`, so a local change does not re-run it. */
export const NOTEBOOK_PULL_KEY = ['notebook-pull'] as const;
/** The note an editor opened. Not under `NOTEBOOK_KEY`: the editor reads it once, then owns it. */
export const notebookOpenKey = (id: string) => ['notebook-open', id] as const;
