import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { NOTE_LINK_ENTITY_TYPES } from '@boro/schemas';
import { createDb, type Database } from '../client.js';
import { seedLearner, seedMvp } from '../seed/mvp.js';
import {
  deleteNoteFolder,
  findNote,
  listNoteFolders,
  listNoteRevisions,
  listNotes,
  searchNotes,
  upsertNoteFolder,
  writeNote,
  type NoteRecord,
  type NoteWrite,
} from '../queries/notebook.js';
import { noteRevisions } from '../schema/learning.js';
import { eq, sql } from 'drizzle-orm';

/**
 * The Notebook's queries against a REAL Postgres; skips loudly without one. The
 * `decide` here is a stand-in for the engine's `mergeNoteEdit` — this file tests the
 * owner scoping, the lock, the folder fall-back, links, revisions and search, not the
 * merge rule.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('notebookQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

const T = (n: number): string => new Date(Date.UTC(2026, 11, 4, 10, 0, n)).toISOString();

function plainWrite(over: Partial<NoteWrite> = {}): NoteWrite {
  return {
    title: 'Present perfect',
    bodyRich: { type: 'doc', text: 'has/have + V3' },
    bodyPlain: 'has/have + V3',
    folderId: null,
    pinned: false,
    links: [],
    fieldClocks: { title: T(0), body: T(0) },
    clientUpdatedAt: T(0),
    deleted: false,
    changed: true,
    losingBody: null,
    ...over,
  };
}

describeDb('notebook queries', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 4 });
    await seedMvp(db);
  }, 60_000);

  async function put(
    userId: string,
    noteId: string,
    write: Partial<NoteWrite> = {},
    opts: { folderId?: string | null; now?: string; mustExist?: boolean } = {},
  ) {
    let seen: { current: NoteRecord | null; folderExists: boolean } | null = null;
    const outcome = await writeNote(db, {
      userId,
      noteId,
      now: opts.now ?? T(1),
      folderId: opts.folderId,
      mustExist: opts.mustExist ?? false,
      decide: (current, folderExists) => {
        seen = { current, folderExists };
        return plainWrite({
          ...write,
          ...(opts.folderId !== undefined ? { folderId: folderExists ? opts.folderId : null } : {}),
        });
      },
    });
    return { outcome, seen: seen as { current: NoteRecord | null; folderExists: boolean } | null };
  }

  it('creates a note under the device id, reads it back, and scopes it to its owner', async () => {
    const owner = await seedLearner(db, randomUUID());
    const other = await seedLearner(db, randomUUID());
    const noteId = randomUUID();
    const { outcome, seen } = await put(owner, noteId);
    expect(seen?.current).toBeNull();
    expect(outcome.kind).toBe('ok');
    const note = await findNote(db, owner, noteId);
    expect(note?.title).toBe('Present perfect');
    expect(note?.clientUpdatedAt).toBe(T(0));
    expect(note?.updatedAt).toBe(T(1));
    expect(note?.createdAt).toBe(T(1));
    expect(note?.fieldClocks).toEqual({ title: T(0), body: T(0) });

    expect(await findNote(db, other, noteId)).toBeNull();
    // Another learner cannot write to it either, and learns nothing.
    const stolen = await put(other, noteId, { title: 'mine now' });
    expect(stolen.outcome.kind).toBe('not_found');
    expect((await findNote(db, owner, noteId))?.title).toBe('Present perfect');
  });

  it('a delete of a note the learner does not have is not_found, and writes nothing', async () => {
    const owner = await seedLearner(db, randomUUID());
    const r = await put(owner, randomUUID(), {}, { mustExist: true });
    expect(r.outcome.kind).toBe('not_found');
  });

  it('a null decision writes nothing', async () => {
    const owner = await seedLearner(db, randomUUID());
    const noteId = randomUUID();
    await put(owner, noteId);
    const r = await writeNote(db, {
      userId: owner,
      noteId,
      now: T(9),
      folderId: undefined,
      mustExist: false,
      decide: () => null,
    });
    expect(r.kind === 'ok' && r.note.updatedAt).toBe(T(1));
  });

  it('soft-deletes, hides from reads, and keeps the first deleted_at on a repeat', async () => {
    const owner = await seedLearner(db, randomUUID());
    const noteId = randomUUID();
    await put(owner, noteId);
    await put(owner, noteId, { deleted: true }, { now: T(2) });
    expect(await findNote(db, owner, noteId)).toBeNull();
    const again = await put(owner, noteId, { deleted: true }, { now: T(3) });
    expect(again.seen?.current?.deletedAt).toBe(T(2));
    expect(again.outcome.kind === 'ok' && again.outcome.note.deletedAt).toBe(T(2));
    // Brought back.
    await put(owner, noteId, { deleted: false }, { now: T(4) });
    expect((await findNote(db, owner, noteId))?.deletedAt).toBeNull();
  });

  it('files under the learner’s own folder only; a missing or foreign one falls back to none', async () => {
    const owner = await seedLearner(db, randomUUID());
    const other = await seedLearner(db, randomUUID());
    const mine = randomUUID();
    const theirs = randomUUID();
    await upsertNoteFolder(db, {
      userId: owner,
      folderId: mine,
      name: 'Grammar',
      ordinal: undefined,
      now: T(0),
    });
    await upsertNoteFolder(db, {
      userId: other,
      folderId: theirs,
      name: 'X',
      ordinal: undefined,
      now: T(0),
    });

    const a = await put(owner, randomUUID(), {}, { folderId: mine });
    expect(a.seen?.folderExists).toBe(true);
    expect(a.outcome.kind === 'ok' && a.outcome.note.folderId).toBe(mine);
    const b = await put(owner, randomUUID(), {}, { folderId: theirs });
    expect(b.seen?.folderExists).toBe(false);
    expect(b.outcome.kind === 'ok' && b.outcome.note.folderId).toBeNull();
    const c = await put(owner, randomUUID(), {}, { folderId: randomUUID() });
    expect(c.outcome.kind === 'ok' && c.outcome.note.folderId).toBeNull();
  });

  it('replaces links as a set and leaves them alone when told to', async () => {
    const owner = await seedLearner(db, randomUUID());
    const noteId = randomUUID();
    const w = { entityType: 'word', entityId: randomUUID() };
    const l = { entityType: 'lesson', entityId: randomUUID() };
    await put(owner, noteId, { links: [w, l] });
    expect((await findNote(db, owner, noteId))?.links).toHaveLength(2);
    await put(owner, noteId, { links: null });
    expect((await findNote(db, owner, noteId))?.links).toHaveLength(2);
    await put(owner, noteId, { links: [l] });
    expect((await findNote(db, owner, noteId))?.links).toEqual([l]);
    await put(owner, noteId, { links: [] });
    expect((await findNote(db, owner, noteId))?.links).toEqual([]);
  });

  it('keeps a losing body once, however often it is replayed, and lists it to the owner only', async () => {
    const owner = await seedLearner(db, randomUUID());
    const other = await seedLearner(db, randomUUID());
    const noteId = randomUUID();
    await put(owner, noteId);
    const losing = { type: 'doc', text: 'the other device' };
    const r1 = await put(owner, noteId, { losingBody: losing }, { now: T(2) });
    const r2 = await put(
      owner,
      noteId,
      { losingBody: { text: 'the other device', type: 'doc' }, changed: false },
      { now: T(3) },
    );
    // Keeping a loser alone does not move the note up the list.
    expect(r2.outcome.kind === 'ok' && r2.outcome.note.updatedAt).toBe(T(2));
    const id1 = r1.outcome.kind === 'ok' ? r1.outcome.revisionId : null;
    const id2 = r2.outcome.kind === 'ok' ? r2.outcome.revisionId : null;
    expect(id1).not.toBeNull();
    expect(id2).toBe(id1);
    const rows = await db.select().from(noteRevisions).where(eq(noteRevisions.noteId, noteId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.reason).toBe('sync_conflict');

    await put(owner, noteId, { losingBody: { text: 'a second loss' } }, { now: T(4) });
    const page1 = await listNoteRevisions(db, { userId: owner, noteId, limit: 1, after: null });
    expect(page1?.map((r) => r.bodyRich)).toEqual([{ text: 'a second loss' }]);
    const last = page1?.[0];
    if (last === undefined) throw new Error('no revision');
    const page2 = await listNoteRevisions(db, {
      userId: owner,
      noteId,
      limit: 5,
      after: { createdAt: last.createdAt, id: last.id },
    });
    expect(page2?.map((r) => r.bodyRich)).toEqual([losing]);
    expect(
      await listNoteRevisions(db, { userId: other, noteId, limit: 5, after: null }),
    ).toBeNull();
  });

  it('lists newest-updated first, pages by keyset, filters by folder, and skips deleted', async () => {
    const owner = await seedLearner(db, randomUUID());
    const folder = randomUUID();
    await upsertNoteFolder(db, {
      userId: owner,
      folderId: folder,
      name: 'F',
      ordinal: undefined,
      now: T(0),
    });
    const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    await put(owner, ids[0] as string, {}, { now: T(10) });
    await put(owner, ids[1] as string, {}, { now: T(11), folderId: folder });
    await put(owner, ids[2] as string, {}, { now: T(12) });
    await put(owner, ids[3] as string, { deleted: true }, { now: T(13) });

    const first = await listNotes(db, { userId: owner, limit: 2, after: null });
    expect(first.map((n) => n.id)).toEqual([ids[2], ids[1]]);
    const last = first[1];
    if (last === undefined) throw new Error('page');
    const second = await listNotes(db, {
      userId: owner,
      limit: 2,
      after: { updatedAt: last.updatedAt, id: last.id },
    });
    expect(second.map((n) => n.id)).toEqual([ids[0]]);
    const inFolder = await listNotes(db, {
      userId: owner,
      folderId: folder,
      limit: 10,
      after: null,
    });
    expect(inFolder.map((n) => n.id)).toEqual([ids[1]]);
  });

  it('searches whole words in Bangla and English, fragments, and only the learner’s own', async () => {
    const owner = await seedLearner(db, randomUUID());
    const other = await seedLearner(db, randomUUID());
    const bn = randomUUID();
    const en = randomUUID();
    await put(owner, bn, { title: 'কাল', bodyPlain: 'আমি বাংলায় গান গাই' }, { now: T(20) });
    await put(
      owner,
      en,
      { title: 'Tense', bodyPlain: 'Present perfect: has/have + V3' },
      { now: T(21) },
    );
    await put(other, randomUUID(), { bodyPlain: 'আমি বাংলায় গান গাই' }, { now: T(22) });

    const word = await searchNotes(db, { userId: owner, q: 'গান', limit: 10, after: null });
    expect(word.map((n) => n.id)).toEqual([bn]);
    const fragment = await searchNotes(db, { userId: owner, q: 'বাংলা', limit: 10, after: null });
    expect(fragment.map((n) => n.id)).toEqual([bn]);
    const english = await searchNotes(db, { userId: owner, q: 'PERFECT', limit: 10, after: null });
    expect(english.map((n) => n.id)).toEqual([en]);
    const title = await searchNotes(db, { userId: owner, q: 'tens', limit: 10, after: null });
    expect(title.map((n) => n.id)).toEqual([en]);
    // LIKE metacharacters are literal.
    expect(await searchNotes(db, { userId: owner, q: '%', limit: 10, after: null })).toEqual([]);
    const page = await searchNotes(db, { userId: owner, q: 'a', limit: 1, after: null });
    expect(page.map((n) => n.id)).toEqual([en]);
  });

  it('creates, renames, reorders, lists and deletes folders; notes fall back to no folder', async () => {
    const owner = await seedLearner(db, randomUUID());
    const other = await seedLearner(db, randomUUID());
    const a = randomUUID();
    const b = randomUUID();
    expect(
      await upsertNoteFolder(db, {
        userId: owner,
        folderId: a,
        name: 'Words',
        ordinal: 2,
        now: T(0),
      }),
    ).toMatchObject({ id: a, name: 'Words', ordinal: 2, createdAt: T(0) });
    await upsertNoteFolder(db, {
      userId: owner,
      folderId: b,
      name: 'Grammar',
      ordinal: undefined,
      now: T(1),
    });
    expect((await listNoteFolders(db, owner)).map((f) => f.id)).toEqual([b, a]);

    // Rename keeps the order; a reorder moves it.
    const renamed = await upsertNoteFolder(db, {
      userId: owner,
      folderId: a,
      name: 'শব্দ',
      ordinal: undefined,
      now: T(2),
    });
    expect(renamed).toMatchObject({ name: 'শব্দ', ordinal: 2 });
    await upsertNoteFolder(db, {
      userId: owner,
      folderId: b,
      name: 'Grammar',
      ordinal: 5,
      now: T(3),
    });
    expect((await listNoteFolders(db, owner)).map((f) => f.id)).toEqual([a, b]);

    // Another learner can neither rename nor delete it, nor see it.
    expect(
      await upsertNoteFolder(db, {
        userId: other,
        folderId: a,
        name: 'x',
        ordinal: undefined,
        now: T(4),
      }),
    ).toBeNull();
    expect(await deleteNoteFolder(db, { userId: other, folderId: a })).toBe(false);
    expect(await listNoteFolders(db, other)).toEqual([]);

    const noteId = randomUUID();
    await put(owner, noteId, {}, { folderId: a });
    expect(await deleteNoteFolder(db, { userId: owner, folderId: a })).toBe(true);
    expect(await deleteNoteFolder(db, { userId: owner, folderId: a })).toBe(false);
    expect((await findNote(db, owner, noteId))?.folderId).toBeNull();
  });

  it('keeps the note_links entity types and the Zod enum in step (CLAUDE.md §3.5)', async () => {
    const [row] = await db.execute<{ def: string }>(
      sql`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'note_links_entity_type_check'`,
    );
    const inCheck = [...(row?.def ?? '').matchAll(/'([a-z_]+)'::text/g)].map((m) => m[1]);
    expect([...inCheck].sort()).toEqual([...NOTE_LINK_ENTITY_TYPES].sort());
  });
});
