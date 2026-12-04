import { describe, expect, it } from 'vitest';
import {
  DeleteNoteRequest,
  EMPTY_NOTE_DOC,
  NOTE_LIMITS,
  NoteSearchQuery,
  OutboxOperation,
  SyncNoteDeletePayload,
  SyncNoteFolderDeletePayload,
  SyncNoteFolderUpsertPayload,
  SyncNoteUpsertPayload,
  UpsertNoteFolderRequest,
  UpsertNoteRequest,
} from '../index.js';

const ID = '00000000-0000-4000-8000-000000000001';
const NOW = '2026-12-04T09:00:00.000Z';

describe('the Notebook contract (T-047a)', () => {
  it('takes a partial edit: only the clocks are required', () => {
    expect(UpsertNoteRequest.safeParse({ clientUpdatedAt: NOW, baseUpdatedAt: null }).success).toBe(
      true,
    );
    expect(UpsertNoteRequest.safeParse({ baseUpdatedAt: null }).success).toBe(false);
    expect(UpsertNoteRequest.safeParse({ clientUpdatedAt: NOW, title: 't' }).success).toBe(false);
  });

  it('sends bodyRich and bodyPlain together or not at all', () => {
    const base = { clientUpdatedAt: NOW, baseUpdatedAt: NOW };
    expect(
      UpsertNoteRequest.safeParse({ ...base, bodyRich: EMPTY_NOTE_DOC, bodyPlain: '' }).success,
    ).toBe(true);
    expect(UpsertNoteRequest.safeParse({ ...base, bodyRich: EMPTY_NOTE_DOC }).success).toBe(false);
    expect(UpsertNoteRequest.safeParse({ ...base, bodyPlain: 'x' }).success).toBe(false);
  });

  it('bounds the body, the title and the links', () => {
    const base = { clientUpdatedAt: NOW, baseUpdatedAt: null };
    const big = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'x'.repeat(NOTE_LIMITS.bodyRichChars) }],
        },
      ],
    };
    expect(UpsertNoteRequest.safeParse({ ...base, bodyRich: big, bodyPlain: '' }).success).toBe(
      false,
    );
    expect(
      UpsertNoteRequest.safeParse({ ...base, title: 'x'.repeat(NOTE_LIMITS.titleChars + 1) })
        .success,
    ).toBe(false);
    const link = { entityType: 'word', entityId: ID };
    expect(
      UpsertNoteRequest.safeParse({
        ...base,
        links: Array.from({ length: NOTE_LIMITS.linksPerNote + 1 }, () => link),
      }).success,
    ).toBe(false);
    expect(
      UpsertNoteRequest.safeParse({ ...base, links: [{ entityType: 'exam', entityId: ID }] })
        .success,
    ).toBe(false);
  });

  it('trims a folder name and a search query, and refuses them empty', () => {
    expect(UpsertNoteFolderRequest.parse({ name: '  শব্দ ' }).name).toBe('শব্দ');
    expect(UpsertNoteFolderRequest.safeParse({ name: '   ' }).success).toBe(false);
    expect(
      UpsertNoteFolderRequest.safeParse({ name: 'x', ordinal: NOTE_LIMITS.folderOrdinalMax + 1 })
        .success,
    ).toBe(false);
    expect(NoteSearchQuery.parse({ q: ' গান ' })).toEqual({ q: 'গান', limit: 20 });
    expect(NoteSearchQuery.safeParse({ q: ' ' }).success).toBe(false);
  });

  it('carries the four offline operations with their online bodies', () => {
    for (const op of ['note.upsert', 'note.delete', 'note_folder.upsert', 'note_folder.delete']) {
      expect(OutboxOperation.safeParse(op).success).toBe(true);
    }
    expect(
      SyncNoteUpsertPayload.safeParse({
        noteId: ID,
        body: { clientUpdatedAt: NOW, baseUpdatedAt: null, title: 't' },
      }).success,
    ).toBe(true);
    expect(
      SyncNoteDeletePayload.safeParse({
        noteId: ID,
        body: DeleteNoteRequest.parse({ clientUpdatedAt: NOW }),
      }).success,
    ).toBe(true);
    expect(
      SyncNoteFolderUpsertPayload.safeParse({ folderId: ID, body: { name: 'x' } }).success,
    ).toBe(true);
    expect(SyncNoteFolderDeletePayload.safeParse({ folderId: ID }).success).toBe(true);
    expect(SyncNoteFolderDeletePayload.safeParse({ folderId: 'nope' }).success).toBe(false);
  });
});
