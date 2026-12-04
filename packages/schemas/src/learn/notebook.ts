import { z } from 'zod';
import { IsoDateTime, Uuid, paginated } from '../common/primitives.js';
import { NOTE_DOC_LIMITS, NoteDoc } from './noteDoc.js';

/**
 * The Notebook (খাতা) — `03 RV-7`, `06 §7.6`, `05 §8.3`, T-047a (AQ36, `24 §5` P115).
 *
 * A learner's private notes (CLAUDE.md §10). Offline-first (I2): the DEVICE names every
 * note and folder (a UUID), so it can create, edit and delete with the radio off and
 * replay later through `POST /v1/sync/batch`. Two devices editing the same note
 * converge by last-writer-wins per FIELD (`05 §8.3`), each field carrying the client
 * time of the edit that set it; a body that loses is kept in `note_revisions`.
 *
 * Bounds below are abuse limits, not product rules: a note is a page of study notes,
 * not a book (P116).
 */
export const NOTE_LIMITS = {
  titleChars: 200,
  bodyPlainChars: 20_000,
  /** The serialised `bodyRich` document, in UTF-16 code units. */
  bodyRichChars: NOTE_DOC_LIMITS.serialisedChars,
  linksPerNote: 20,
  folderNameChars: 80,
  searchQueryChars: 200,
  folderOrdinalMax: 10_000,
} as const;

/**
 * The fields last-writer-wins resolves one by one (`05 §8.3`). `body` is `bodyRich` and
 * `bodyPlain` together; `deleted` is the soft delete. Moves with the engine's
 * `NOTE_CLOCK_FIELDS` (a parity test in `apps/api`).
 */
export const NOTE_FIELDS = ['title', 'body', 'folderId', 'pinned', 'links', 'deleted'] as const;
export const NoteField = z.enum(NOTE_FIELDS);
export type NoteField = z.infer<typeof NoteField>;

/**
 * What a note can link to — `06 §7.6`'s `note_links.entity_type` CHECK, exactly. The
 * CHECK and this enum move together (the CLAUDE.md §3.5 rule); a parity test in
 * `packages/db` fails if they drift.
 */
export const NOTE_LINK_ENTITY_TYPES = [
  'word',
  'word_sense',
  'skill',
  'lesson',
  'mnemonic',
] as const;
export const NoteLinkEntityType = z.enum(NOTE_LINK_ENTITY_TYPES);
export type NoteLinkEntityType = z.infer<typeof NoteLinkEntityType>;

export const NoteLink = z.object({ entityType: NoteLinkEntityType, entityId: Uuid });
export type NoteLink = z.infer<typeof NoteLink>;

/**
 * `06 §7.6` `body_rich`: the Notebook's document format (`noteDoc.ts`, DBQ14 decided
 * 2026-12-05) — a strict subset of ProseMirror's document JSON. A write must be one;
 * the server still reads nothing inside it. `bodyPlain` is the client's plain-text
 * rendering of it (`noteDocPlainText`), which full-text search indexes.
 */
export const NoteBodyRich = NoteDoc;
export type NoteBodyRich = z.infer<typeof NoteBodyRich>;

/**
 * `PUT /v1/notes/{noteId}` — create the note, or edit it. `Idempotency-Key` required.
 *
 * Send ONLY the fields this edit changed: a field left out keeps its value, which is
 * what lets two devices' edits to different fields both survive. `bodyRich` and
 * `bodyPlain` travel together, as one field. `clientUpdatedAt` is when the learner made
 * the edit (the device clock); `baseUpdatedAt` is the note's `clientUpdatedAt` as this
 * device last had it — null for a note it is creating — so the server can tell a
 * concurrent edit from a later one.
 */
export const UpsertNoteRequest = z
  .object({
    clientUpdatedAt: IsoDateTime,
    baseUpdatedAt: IsoDateTime.nullable(),
    title: z.string().max(NOTE_LIMITS.titleChars).nullable().optional(),
    bodyRich: NoteBodyRich.optional(),
    bodyPlain: z.string().max(NOTE_LIMITS.bodyPlainChars).optional(),
    /** A folder that no longer exists, or is not this learner's, files the note under
     *  no folder — the same place `ON DELETE SET NULL` puts it (P115). */
    folderId: Uuid.nullable().optional(),
    pinned: z.boolean().optional(),
    /** The whole set; replaces the previous one. Duplicates are dropped. */
    links: z.array(NoteLink).max(NOTE_LIMITS.linksPerNote).optional(),
  })
  .refine((b) => (b.bodyRich === undefined) === (b.bodyPlain === undefined), {
    message: 'bodyRich and bodyPlain are sent together',
    path: ['bodyPlain'],
  });
export type UpsertNoteRequest = z.infer<typeof UpsertNoteRequest>;

/** `DELETE /v1/notes/{noteId}` — a soft delete, at the learner's moment of deleting. */
export const DeleteNoteRequest = z.object({ clientUpdatedAt: IsoDateTime });
export type DeleteNoteRequest = z.infer<typeof DeleteNoteRequest>;

export const Note = z.object({
  id: Uuid,
  folderId: Uuid.nullable(),
  title: z.string().nullable(),
  /** A `NoteDoc` for every body written since DBQ14; `{}` (the column default) for a
   *  note never given one. Read it with `parseNoteDoc`, which says which. */
  bodyRich: z.record(z.string(), z.unknown()),
  bodyPlain: z.string(),
  pinned: z.boolean(),
  links: z.array(NoteLink),
  /** The newest client edit time over every field: the next edit's `baseUpdatedAt`. */
  clientUpdatedAt: IsoDateTime,
  createdAt: IsoDateTime,
  /** Server time of the last change that was applied. Lists sort by it. */
  updatedAt: IsoDateTime,
  /** Set on a note that stands deleted after this write; null otherwise. */
  deletedAt: IsoDateTime.nullable(),
});
export type Note = z.infer<typeof Note>;

/**
 * What a PUT or DELETE did. `superseded` names the fields another device had already
 * changed later, so this edit's value for them was not taken. `revisionId` is set when
 * a losing body was kept in `note_revisions` — the client's cue for the one-tap
 * "restore" offer `05 §8.3` asks for.
 */
export const NoteWriteResponse = z.object({
  note: Note,
  superseded: z.array(NoteField),
  revisionId: Uuid.nullable(),
});
export type NoteWriteResponse = z.infer<typeof NoteWriteResponse>;

/** A list row: everything but the rich body and the links. */
export const NoteSummary = z.object({
  id: Uuid,
  folderId: Uuid.nullable(),
  title: z.string().nullable(),
  bodyPlain: z.string(),
  pinned: z.boolean(),
  clientUpdatedAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type NoteSummary = z.infer<typeof NoteSummary>;

/** `GET /v1/notes` — newest-updated first; `folderId` narrows to one folder. */
export const NoteListQuery = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  folderId: Uuid.optional(),
});
export type NoteListQuery = z.infer<typeof NoteListQuery>;

export const NoteListResponse = paginated(NoteSummary);
export type NoteListResponse = z.infer<typeof NoteListResponse>;

/** `GET /v1/notes/search?q=` — the learner's own notes only, newest-updated first. */
export const NoteSearchQuery = z.object({
  q: z.string().trim().min(1).max(NOTE_LIMITS.searchQueryChars),
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type NoteSearchQuery = z.infer<typeof NoteSearchQuery>;

/** A body kept by a sync conflict (`05 §8.3`), newest first. */
export const NoteRevision = z.object({
  id: Uuid,
  bodyRich: z.record(z.string(), z.unknown()),
  reason: z.enum(['sync_conflict', 'manual_save']),
  createdAt: IsoDateTime,
});
export type NoteRevision = z.infer<typeof NoteRevision>;

export const NoteRevisionListResponse = paginated(NoteRevision);
export type NoteRevisionListResponse = z.infer<typeof NoteRevisionListResponse>;

/** `PUT /v1/notes/folders/{folderId}` — create, or rename / reorder. */
export const UpsertNoteFolderRequest = z.object({
  name: z.string().trim().min(1).max(NOTE_LIMITS.folderNameChars),
  /** Omitted on a rename: the order stays. A new folder defaults to 0. */
  ordinal: z.number().int().min(0).max(NOTE_LIMITS.folderOrdinalMax).optional(),
});
export type UpsertNoteFolderRequest = z.infer<typeof UpsertNoteFolderRequest>;

export const NoteFolder = z.object({
  id: Uuid,
  name: z.string(),
  ordinal: z.number().int(),
  createdAt: IsoDateTime,
});
export type NoteFolder = z.infer<typeof NoteFolder>;

/** `GET /v1/notes/folders` — every folder, by `ordinal` then age. */
export const NoteFolderListResponse = z.object({ data: z.array(NoteFolder) });
export type NoteFolderListResponse = z.infer<typeof NoteFolderListResponse>;

/** `DELETE /v1/notes/folders/{folderId}` — its notes move to no folder. */
export const DeleteNoteFolderResponse = z.object({ folderId: Uuid });
export type DeleteNoteFolderResponse = z.infer<typeof DeleteNoteFolderResponse>;
