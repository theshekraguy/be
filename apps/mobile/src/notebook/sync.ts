/**
 * The Notebook's device half (T-047b, `03 RV-7`, I2, `24 §5` P127): what a save, a
 * delete and a folder change do, and how the device catches up with the server.
 *
 * **Every write goes through the outbox, online or not.** It lands in the local store
 * and as an outbox entry together, and the outbox is asked to send at once. One path
 * keeps the order the learner acted in (a folder made offline exists before the note
 * filed in it; a rename is never overtaken by an older one), and the server's
 * field-by-field merge (P115) settles edits from other devices.
 *
 * **Catching up** (`pullNotebook`) replaces a local note with the server's only when the
 * device has no unsent write for it and the server's clock is not behind the device's:
 * an edit not yet sent is never overwritten by an older copy. A note missing from a
 * complete server list, with nothing unsent, was deleted elsewhere and goes.
 *
 * Everything outside is injected, so this runs in Vitest with no SQLite and no network.
 */
import { C } from '@boro/learning-engine';
import {
  NOTE_LIMITS,
  noteDocPlainText,
  parseNoteDoc,
  type Note,
  type NoteDoc,
  type NoteFolderListResponse,
  type NoteListResponse,
  type NoteSummary,
  type OutboxOperation,
  type UpsertNoteRequest,
} from '@boro/schemas';
import { ApiError } from '../api/errors';
import { isNetworkFailure } from '../net/connectivity';
import type { QueuedPayload } from '../offline/outbox';
import {
  searchTerms,
  type LocalFolder,
  type LocalNote,
  type LocalNoteSummary,
  type NotebookStore,
} from './store';

export type NotebookOperation =
  'note.upsert' | 'note.delete' | 'note_folder.upsert' | 'note_folder.delete';

export interface NotebookDeps {
  readonly store: NotebookStore;
  /** Queues one outbox entry (validated there; throws `VALIDATION_FAILED` if not valid). */
  readonly queue: <Op extends NotebookOperation>(
    op: Op,
    payload: QueuedPayload<Op>,
  ) => Promise<void>;
  /** Asks the outbox to send now. Never awaited: the write is already safe. */
  readonly kick: () => void;
  /** Epoch milliseconds. */
  readonly now: () => number;
  readonly newId: () => string;
}

export interface NotebookRemote {
  readonly listNotes: (cursor: string | undefined, limit: number) => Promise<NoteListResponse>;
  readonly getNote: (id: string) => Promise<Note>;
  readonly listFolders: () => Promise<NoteFolderListResponse>;
  readonly searchNotes: (q: string) => Promise<NoteListResponse>;
  /** Notes and folders with an outbox entry not yet applied (pending or quarantined). */
  readonly pendingIds: () => Promise<PendingIds>;
}

export interface PendingIds {
  readonly notes: ReadonlySet<string>;
  readonly folders: ReadonlySet<string>;
}

/** What the editor holds: the three fields it edits. */
export interface NoteDraft {
  readonly title: string;
  readonly doc: NoteDoc;
  readonly folderId: string | null;
}

/**
 * The client time of an edit: now, or one millisecond after the edit it builds on when
 * the device clock is behind it. An edit made after seeing a version must win over that
 * version in the server's last-writer-wins (P115), whatever this phone's clock says.
 */
export function editClock(nowMs: number, base: string | null): string {
  const after = base === null ? Number.NEGATIVE_INFINITY : Date.parse(base) + 1;
  return new Date(Math.max(nowMs, after)).toISOString();
}

/** The ids an outbox holds work for, read from each entry's payload. */
export function pendingIdsOf(
  rows: readonly { readonly operation: OutboxOperation; readonly payload: string }[],
): PendingIds {
  const notes = new Set<string>();
  const folders = new Set<string>();
  for (const row of rows) {
    if (!row.operation.startsWith('note')) continue;
    let payload: unknown;
    try {
      payload = JSON.parse(row.payload);
    } catch {
      continue;
    }
    if (typeof payload !== 'object' || payload === null) continue;
    const p = payload as { noteId?: unknown; folderId?: unknown };
    if (row.operation.startsWith('note.') && typeof p.noteId === 'string') notes.add(p.noteId);
    if (row.operation.startsWith('note_folder.') && typeof p.folderId === 'string') {
      folders.add(p.folderId);
    }
  }
  return { notes, folders };
}

function titleOf(text: string): string | null {
  const trimmed = text.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export type SaveResult =
  | { readonly kind: 'saved'; readonly note: LocalNote; readonly created: boolean }
  /** Nothing differs from what is stored. */
  | { readonly kind: 'unchanged' }
  /** A new note with nothing in it: nothing is created. */
  | { readonly kind: 'empty' }
  /** Over `NOTE_LIMITS`: not saved, so the learner can shorten it. */
  | { readonly kind: 'too_long' };

/**
 * Saves the editor's draft of `noteId`: only the fields that changed (P115), stored
 * here and queued for the server. A note whose rich body has not been downloaded keeps
 * its body: the editor shows it read-only, and only a title or folder change is sent.
 */
export async function saveNote(
  deps: NotebookDeps,
  noteId: string,
  draft: NoteDraft,
): Promise<SaveResult> {
  const prior = await deps.store.get(noteId);
  if (prior?.deleted === true) return { kind: 'unchanged' };
  const title = titleOf(draft.title);
  const bodyPlain = noteDocPlainText(draft.doc);
  const bodyJson = JSON.stringify(draft.doc);

  if (prior === null && title === null && bodyPlain.trim().length === 0) return { kind: 'empty' };

  const bodyEditable = prior === null || prior.bodyRich !== null;
  const titleChanged = prior === null ? title !== null : title !== prior.title;
  const bodyChanged = bodyEditable && (prior === null || prior.bodyRich !== bodyJson);
  const folderChanged = (prior?.folderId ?? null) !== draft.folderId;
  if (prior !== null && !titleChanged && !bodyChanged && !folderChanged)
    return { kind: 'unchanged' };
  if (
    bodyChanged &&
    (bodyJson.length > NOTE_LIMITS.bodyRichChars || bodyPlain.length > NOTE_LIMITS.bodyPlainChars)
  ) {
    return { kind: 'too_long' };
  }

  const now = deps.now();
  const clientUpdatedAt = editClock(now, prior?.clientUpdatedAt ?? null);
  const body: UpsertNoteRequest = {
    clientUpdatedAt,
    baseUpdatedAt: prior?.clientUpdatedAt ?? null,
    ...(titleChanged ? { title } : {}),
    ...(bodyChanged ? { bodyRich: draft.doc, bodyPlain } : {}),
    ...(folderChanged ? { folderId: draft.folderId } : {}),
  };
  await deps.queue('note.upsert', { noteId, body });
  const note: LocalNote = {
    id: noteId,
    folderId: draft.folderId,
    title,
    bodyRich: bodyChanged ? bodyJson : (prior?.bodyRich ?? null),
    bodyPlain: bodyChanged ? bodyPlain : (prior?.bodyPlain ?? ''),
    clientUpdatedAt,
    sortAt: now,
    deleted: false,
  };
  await deps.store.put(note);
  deps.kick();
  return { kind: 'saved', note, created: prior === null };
}

/** Soft-deletes a note (`06 §7.6`): hidden here at once, deleted on the server at sync. */
export async function deleteNote(deps: NotebookDeps, noteId: string): Promise<boolean> {
  const prior = await deps.store.get(noteId);
  if (prior === null || prior.deleted) return false;
  const now = deps.now();
  const clientUpdatedAt = editClock(now, prior.clientUpdatedAt);
  await deps.queue('note.delete', { noteId, body: { clientUpdatedAt } });
  await deps.store.put({ ...prior, deleted: true, clientUpdatedAt, sortAt: now });
  deps.kick();
  return true;
}

/** Creates a folder (no id) or renames one. A blank name does nothing. */
export async function saveFolder(
  deps: NotebookDeps,
  folderId: string | null,
  name: string,
): Promise<LocalFolder | null> {
  const trimmed = name.trim().slice(0, NOTE_LIMITS.folderNameChars);
  if (trimmed.length === 0) return null;
  const id = folderId ?? deps.newId();
  const prior = (await deps.store.folders()).find((f) => f.id === id) ?? null;
  if (prior?.name === trimmed) return prior;
  await deps.queue('note_folder.upsert', { folderId: id, body: { name: trimmed } });
  const folder: LocalFolder = {
    id,
    name: trimmed,
    ordinal: prior?.ordinal ?? 0,
    createdAt: prior?.createdAt ?? deps.now(),
  };
  await deps.store.putFolder(folder);
  deps.kick();
  return folder;
}

/** Deletes a folder; its notes stay, in no folder (`06 §7.6` `ON DELETE SET NULL`). */
export async function deleteFolder(deps: NotebookDeps, folderId: string): Promise<void> {
  await deps.queue('note_folder.delete', { folderId });
  await deps.store.removeFolders([folderId]);
  await deps.store.unfile(folderId);
  deps.kick();
}

function laterOrSame(a: string, b: string): boolean {
  return Date.parse(a) >= Date.parse(b);
}

function fromSummary(s: NoteSummary, bodyRich: string | null): LocalNote {
  return {
    id: s.id,
    folderId: s.folderId,
    title: s.title,
    bodyRich,
    bodyPlain: s.bodyPlain,
    clientUpdatedAt: s.clientUpdatedAt,
    sortAt: Date.parse(s.updatedAt),
    deleted: false,
  };
}

/** A server note as the device stores it. A body that is not a `NoteDoc` reads as plain lines. */
export function fromNote(note: Note): LocalNote {
  const doc = parseNoteDoc(note.bodyRich) ?? plainDoc(note.bodyPlain);
  return fromSummary(note, JSON.stringify(doc));
}

/** Plain text as a document: one paragraph per line. */
export function plainDoc(text: string): NoteDoc {
  return {
    type: 'doc',
    content: text
      .split(/\r?\n/)
      .map((line) =>
        line.length === 0
          ? { type: 'paragraph' as const }
          : { type: 'paragraph' as const, content: [{ type: 'text' as const, text: line }] },
      ),
  };
}

export interface PullResult {
  /** Every page was read, so a note missing from it is gone from the server. */
  readonly complete: boolean;
  readonly updated: number;
  readonly removed: number;
}

/**
 * Brings the device up to date with the server: folders, then every note's summary,
 * then the bodies of notes changed elsewhere (up to `C.notebook.bodyFetchMax`).
 * Throws what the network throws; the caller treats a network failure as "offline".
 */
export async function pullNotebook(
  deps: NotebookDeps,
  remote: NotebookRemote,
): Promise<PullResult> {
  const { store } = deps;
  const serverFolders = (await remote.listFolders()).data;
  const summaries: NoteSummary[] = [];
  let cursor: string | undefined;
  let complete = false;
  for (let page = 0; page < C.notebook.pullMaxPages; page++) {
    const res = await remote.listNotes(cursor, C.notebook.pullPageSize);
    summaries.push(...res.data);
    if (res.nextCursor === null) {
      complete = true;
      break;
    }
    cursor = res.nextCursor;
  }
  // Read after the server, so a write queued meanwhile still counts as unsent.
  const pending = await remote.pendingIds();

  const localFolders = await store.folders();
  const serverFolderIds = new Set(serverFolders.map((f) => f.id));
  for (const f of serverFolders) {
    if (pending.folders.has(f.id)) continue;
    await store.putFolder({
      id: f.id,
      name: f.name,
      ordinal: f.ordinal,
      createdAt: Date.parse(f.createdAt),
    });
  }
  await store.removeFolders(
    localFolders
      .filter((f) => !serverFolderIds.has(f.id) && !pending.folders.has(f.id))
      .map((f) => f.id),
  );

  let updated = 0;
  const needBody: string[] = [];
  for (const s of summaries) {
    if (pending.notes.has(s.id)) continue;
    const local = await store.get(s.id);
    if (local !== null && !laterOrSame(s.clientUpdatedAt, local.clientUpdatedAt)) continue;
    const same = local !== null && local.clientUpdatedAt === s.clientUpdatedAt && !local.deleted;
    const bodyRich = same ? local.bodyRich : null;
    await store.put(fromSummary(s, bodyRich));
    if (!same) updated++;
    if (bodyRich === null) needBody.push(s.id);
  }

  let removed = 0;
  if (complete) {
    const onServer = new Set(summaries.map((s) => s.id));
    const gone = (await store.clocks())
      .map((c) => c.id)
      .filter((id) => !onServer.has(id) && !pending.notes.has(id));
    await store.remove(gone);
    removed = gone.length;
  }

  for (const id of needBody.slice(0, C.notebook.bodyFetchMax)) await fetchBody(deps, remote, id);
  return { complete, updated, removed };
}

/**
 * Downloads one note whole and stores it, unless the device has an unsent edit or a
 * newer copy. Returns the stored note, or null when the server no longer has it.
 */
export async function fetchBody(
  deps: NotebookDeps,
  remote: NotebookRemote,
  id: string,
): Promise<LocalNote | null> {
  let note: Note;
  try {
    note = await remote.getNote(id);
  } catch (err: unknown) {
    if (err instanceof ApiError && err.code === 'NOTE_NOT_FOUND') return null;
    throw err;
  }
  const local = await deps.store.get(id);
  const pending = await remote.pendingIds();
  if (pending.notes.has(id)) return local;
  if (local !== null && !laterOrSame(note.clientUpdatedAt, local.clientUpdatedAt)) return local;
  const stored = fromNote(note);
  await deps.store.put(stored);
  return stored;
}

export type OpenedNote =
  /** The note, from this device or just downloaded. `bodyRich` null: not downloaded. */
  | { readonly kind: 'note'; readonly note: LocalNote }
  /** A note the list asked to create: nothing is stored until something is typed. */
  | { readonly kind: 'new' }
  /** Deleted, or not on this device and the server cannot be asked. */
  | { readonly kind: 'missing' };

/**
 * What the editor opens. The device's copy when it is whole; otherwise the server's,
 * when it answers; otherwise whatever the device has (its body read-only).
 */
export async function openNote(
  deps: NotebookDeps,
  remote: NotebookRemote,
  id: string,
  isNew: boolean,
): Promise<OpenedNote> {
  const local = await deps.store.get(id);
  if (local?.deleted === true) return { kind: 'missing' };
  if (local !== null && local.bodyRich !== null) return { kind: 'note', note: local };
  if (local === null && isNew) return { kind: 'new' };
  try {
    const fetched = await fetchBody(deps, remote, id);
    if (fetched !== null) return { kind: 'note', note: fetched };
  } catch {
    // Offline or refused: fall back to what the device has.
  }
  return local === null ? { kind: 'missing' } : { kind: 'note', note: local };
}

export interface SearchOutcome {
  readonly rows: readonly LocalNoteSummary[];
  /** `server` when the server's search was part of the answer; `device` when offline. */
  readonly source: 'server' | 'device';
}

/**
 * Searches the notebook: the device's copy always, and the server's search when it
 * answers. A note this device holds is shown as the device has it (it may carry an
 * edit not yet sent); a note only the server has is shown from its summary.
 */
export async function searchNotebook(
  deps: NotebookDeps,
  remote: NotebookRemote,
  query: string,
): Promise<SearchOutcome> {
  const terms = searchTerms(query);
  if (terms.length === 0) return { rows: [], source: 'device' };
  const local = await deps.store.search(terms);
  let server: NoteListResponse;
  try {
    server = await remote.searchNotes(query.trim().slice(0, NOTE_LIMITS.searchQueryChars));
  } catch (err: unknown) {
    if (isNetworkFailure(err)) return { rows: local, source: 'device' };
    throw err;
  }
  const known = new Set((await deps.store.clocks()).map((c) => c.id));
  const extra = server.data.filter((s) => !known.has(s.id)).map((s) => fromSummary(s, null));
  const rows = [...local, ...extra].sort(
    (a, b) => b.sortAt - a.sortAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
  );
  return { rows, source: 'server' };
}
