import {
  NOTE_CONTENT_FIELDS,
  mergeNoteEdit,
  noteDeleted,
  noteVersion,
  type Clock,
  type NoteClockField,
  type NoteClocks,
  type NoteEdit,
  type NoteMerge,
  type NoteState,
  type NoteValues,
} from '@boro/learning-engine';
import {
  DeleteNoteFolderResponse,
  IsoDateTime,
  Note,
  NoteFolder,
  NoteFolderListResponse,
  NoteListResponse,
  NoteRevisionListResponse,
  NoteWriteResponse,
  Uuid,
  type CursorQuery,
  type DeleteNoteRequest,
  type NoteListQuery,
  type NoteSearchQuery,
  type UpsertNoteFolderRequest,
  type UpsertNoteRequest,
} from '@boro/schemas';
import {
  deleteNoteFolder,
  findNote,
  listNoteFolders,
  listNoteRevisions,
  listNotes,
  searchNotes,
  upsertNoteFolder,
  writeNote,
  type Database,
  type NoteCursor,
  type NoteRecord,
  type NoteRevisionCursor,
  type NoteSummaryRow,
  type NoteWrite,
} from '@boro/db';
import { AppError, NotFoundError } from '../../common/errors/app-error.js';
import { parseOwnResponse } from '../learn/learn.service.js';

/**
 * The Notebook (খাতা) — ring 2. `03 RV-7`, `06 §7.6`, `05 §8.3`, T-047a (AQ35, P115).
 *
 * Loads the note under the learner lock, hands it and the edit to the engine's
 * `mergeNoteEdit` (field-level last-writer-wins), and writes what the engine decided.
 * The same calls serve the online endpoints and their `/v1/sync/batch` replays.
 *
 * Notes are private (CLAUDE.md §10): every read is scoped to the learner, another
 * learner's note is `NOTE_NOT_FOUND` exactly like a missing one, and nothing here logs
 * a note's text. Nothing is awarded.
 */
export class NotebookService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  async get(userId: string, noteId: string): Promise<Note> {
    const note = await findNote(this.db, userId, noteId);
    if (note === null) throw new NotFoundError('NOTE_NOT_FOUND');
    return parseOwnResponse(Note, toNoteDto(note));
  }

  async list(userId: string, q: NoteListQuery): Promise<NoteListResponse> {
    const after = q.cursor === undefined ? null : decodeNoteCursor(q.cursor);
    const rows = await listNotes(this.db, {
      userId,
      folderId: q.folderId,
      limit: q.limit + 1,
      after,
    });
    return parseOwnResponse(NoteListResponse, notePage(rows, q.limit));
  }

  async search(userId: string, q: NoteSearchQuery): Promise<NoteListResponse> {
    const after = q.cursor === undefined ? null : decodeNoteCursor(q.cursor);
    const rows = await searchNotes(this.db, { userId, q: q.q, limit: q.limit + 1, after });
    return parseOwnResponse(NoteListResponse, notePage(rows, q.limit));
  }

  async revisions(
    userId: string,
    noteId: string,
    q: CursorQuery,
  ): Promise<NoteRevisionListResponse> {
    const after = q.cursor === undefined ? null : decodeRevisionCursor(q.cursor);
    const rows = await listNoteRevisions(this.db, { userId, noteId, limit: q.limit + 1, after });
    if (rows === null) throw new NotFoundError('NOTE_NOT_FOUND');
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return parseOwnResponse(NoteRevisionListResponse, {
      data: page,
      nextCursor:
        rows.length > q.limit && last !== undefined
          ? encodeCursor({ createdAt: last.createdAt, id: last.id })
          : null,
    });
  }

  /** `PUT /v1/notes/{noteId}` and `note.upsert`: create, or edit field by field. */
  async upsert(userId: string, noteId: string, req: UpsertNoteRequest): Promise<NoteWriteResponse> {
    const set: Partial<{ -readonly [K in keyof NoteValues]: NoteValues[K] }> = {};
    if (req.title !== undefined) set.title = req.title;
    if (req.bodyRich !== undefined && req.bodyPlain !== undefined) {
      set.body = { rich: req.bodyRich, plain: req.bodyPlain };
    }
    if (req.folderId !== undefined) set.folderId = req.folderId;
    if (req.pinned !== undefined) set.pinned = req.pinned;
    if (req.links !== undefined) set.links = req.links;

    return this.write(userId, noteId, req.folderId, false, (folderExists) => ({
      at: Date.parse(req.clientUpdatedAt),
      base: req.baseUpdatedAt === null ? null : Date.parse(req.baseUpdatedAt),
      // A folder that is gone, or never was this learner's, files the note under none:
      // where `ON DELETE SET NULL` would have put it. Refusing the edit would throw
      // away the text that came with it (P115).
      set: typeof set.folderId === 'string' && !folderExists ? { ...set, folderId: null } : set,
    }));
  }

  /** `DELETE /v1/notes/{noteId}` and `note.delete`: a soft delete at the client's time. */
  async remove(userId: string, noteId: string, req: DeleteNoteRequest): Promise<NoteWriteResponse> {
    return this.write(userId, noteId, undefined, true, () => ({
      at: Date.parse(req.clientUpdatedAt),
      base: null,
      set: {},
      delete: true,
    }));
  }

  async folders(userId: string): Promise<NoteFolderListResponse> {
    return parseOwnResponse(NoteFolderListResponse, {
      data: await listNoteFolders(this.db, userId),
    });
  }

  /** `PUT /v1/notes/folders/{folderId}` and `note_folder.upsert`. */
  async upsertFolder(
    userId: string,
    folderId: string,
    req: UpsertNoteFolderRequest,
  ): Promise<NoteFolder> {
    const folder = await upsertNoteFolder(this.db, {
      userId,
      folderId,
      name: req.name,
      ordinal: req.ordinal,
      now: this.nowIso(),
    });
    if (folder === null) throw new NotFoundError('NOTE_FOLDER_NOT_FOUND');
    return parseOwnResponse(NoteFolder, folder);
  }

  /** `DELETE /v1/notes/folders/{folderId}` and `note_folder.delete`. */
  async deleteFolder(userId: string, folderId: string): Promise<DeleteNoteFolderResponse> {
    const deleted = await deleteNoteFolder(this.db, { userId, folderId });
    if (!deleted) throw new NotFoundError('NOTE_FOLDER_NOT_FOUND');
    return parseOwnResponse(DeleteNoteFolderResponse, { folderId });
  }

  private async write(
    userId: string,
    noteId: string,
    folderId: string | null | undefined,
    mustExist: boolean,
    editFor: (folderExists: boolean) => NoteEdit,
  ): Promise<NoteWriteResponse> {
    let merge: NoteMerge | null = null;
    const outcome = await writeNote(this.db, {
      userId,
      noteId,
      now: this.nowIso(),
      folderId,
      mustExist,
      decide: (current, folderExists) => {
        const m = mergeNoteEdit(current === null ? null : toState(current), editFor(folderExists));
        merge = m;
        const changed = m.applied.length > 0;
        if (current !== null && !changed && m.losingBody === null) return null;
        return toWrite(m, changed);
      },
    });
    if (outcome.kind === 'not_found') throw new NotFoundError('NOTE_NOT_FOUND');
    const decided = merge as NoteMerge | null;
    return parseOwnResponse(NoteWriteResponse, {
      note: toNoteDto(outcome.note),
      superseded: decided?.superseded ?? [],
      revisionId: outcome.revisionId,
    });
  }

  private nowIso(): string {
    return new Date(this.clock.now()).toISOString();
  }
}

function toState(note: NoteRecord): NoteState {
  const clocks: Partial<Record<NoteClockField, number>> = {};
  for (const field of [...NOTE_CONTENT_FIELDS, 'deleted'] as const) {
    const raw = note.fieldClocks[field];
    const at = raw === undefined ? Number.NaN : Date.parse(raw);
    if (Number.isFinite(at)) clocks[field] = at;
  }
  return {
    values: {
      title: note.title,
      body: { rich: note.bodyRich, plain: note.bodyPlain },
      folderId: note.folderId,
      pinned: note.pinned,
      links: note.links,
    },
    clocks,
  };
}

function toWrite(m: NoteMerge, changed: boolean): NoteWrite {
  const { values, clocks } = m.state;
  return {
    title: values.title,
    bodyRich: { ...values.body.rich },
    bodyPlain: values.body.plain,
    folderId: values.folderId,
    pinned: values.pinned,
    links: m.applied.includes('links') ? [...values.links] : null,
    fieldClocks: clocksToIso(clocks),
    clientUpdatedAt: new Date(noteVersion(clocks)).toISOString(),
    deleted: noteDeleted(clocks),
    changed,
    losingBody: m.losingBody === null ? null : { ...m.losingBody.rich },
  };
}

function clocksToIso(clocks: NoteClocks): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [field, at] of Object.entries(clocks)) {
    if (typeof at === 'number' && Number.isFinite(at)) out[field] = new Date(at).toISOString();
  }
  return out;
}

function toNoteDto(note: NoteRecord): Note {
  return {
    id: note.id,
    folderId: note.folderId,
    title: note.title,
    bodyRich: note.bodyRich,
    bodyPlain: note.bodyPlain,
    pinned: note.pinned,
    links: note.links as Note['links'],
    clientUpdatedAt: note.clientUpdatedAt,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    deletedAt: note.deletedAt,
  };
}

function notePage(rows: readonly NoteSummaryRow[], limit: number): NoteListResponse {
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    data: [...page],
    nextCursor:
      rows.length > limit && last !== undefined
        ? encodeCursor({ updatedAt: last.updatedAt, id: last.id })
        : null,
  };
}

function encodeCursor(c: NoteCursor | NoteRevisionCursor): string {
  return Buffer.from(JSON.stringify(c), 'utf8').toString('base64url');
}

function readCursor(raw: string, timeKey: 'updatedAt' | 'createdAt'): { at: string; id: string } {
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Record<string, unknown>;
    const at = IsoDateTime.safeParse(c[timeKey]);
    const id = Uuid.safeParse(c['id']);
    if (at.success && id.success) return { at: at.data, id: id.data };
  } catch {
    // fall through
  }
  // An unreadable cursor is the client's mistake, not ours: 422, never a 500.
  throw new AppError('VALIDATION_FAILED', { detail: 'cursor is not a notebook cursor' });
}

function decodeNoteCursor(raw: string): NoteCursor {
  const { at, id } = readCursor(raw, 'updatedAt');
  return { updatedAt: at, id };
}

function decodeRevisionCursor(raw: string): NoteRevisionCursor {
  const { at, id } = readCursor(raw, 'createdAt');
  return { createdAt: at, id };
}
