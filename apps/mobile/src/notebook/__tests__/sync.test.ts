import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { C } from '@boro/learning-engine';
import {
  EMPTY_NOTE_DOC,
  NOTE_LIMITS,
  type Note,
  type NoteDoc,
  type NoteFolder,
  type NoteSummary,
} from '@boro/schemas';
import { ApiError } from '../../api/errors';
import { memoryNotebookStore, type NotebookStore } from '../store';
import {
  deleteFolder,
  deleteNote,
  editClock,
  fetchBody,
  openNote,
  pendingIdsOf,
  plainDoc,
  pullNotebook,
  saveFolder,
  saveNote,
  searchNotebook,
  type NotebookDeps,
  type NotebookOperation,
  type NotebookRemote,
} from '../sync';

const T0 = Date.UTC(2026, 11, 5, 9, 0, 0);
const iso = (ms: number): string => new Date(ms).toISOString();
const ID = (n: number): string => `01932000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;

const docOf = (text: string): NoteDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

interface Queued {
  readonly op: NotebookOperation;
  readonly payload: {
    readonly noteId?: string;
    readonly folderId?: string;
    readonly body?: unknown;
  };
}

function harness(store: NotebookStore = memoryNotebookStore()) {
  let now = T0;
  let n = 1000;
  const queued: Queued[] = [];
  let kicks = 0;
  const deps: NotebookDeps = {
    store,
    queue: async (op, payload) => {
      queued.push({ op, payload: payload as Queued['payload'] });
    },
    kick: () => {
      kicks++;
    },
    now: () => now,
    newId: () => ID(n++),
  };
  return {
    deps,
    store,
    queued,
    kicks: () => kicks,
    tick: (ms: number) => {
      now += ms;
    },
  };
}

function summary(id: string, minute: number, patch: Partial<NoteSummary> = {}): NoteSummary {
  return {
    id,
    folderId: null,
    title: `title ${id.slice(-2)}`,
    bodyPlain: `body ${id.slice(-2)}`,
    pinned: false,
    clientUpdatedAt: iso(T0 + minute * 60_000),
    updatedAt: iso(T0 + minute * 60_000 + 500),
    ...patch,
  };
}

function remote(opts: {
  readonly notes?: readonly NoteSummary[];
  readonly folders?: readonly NoteFolder[];
  readonly bodies?: Readonly<Record<string, Record<string, unknown>>>;
  readonly pending?: { notes?: string[]; folders?: string[] };
  readonly pageSize?: number;
  readonly searchFails?: ApiError;
}): NotebookRemote & { readonly gets: string[] } {
  const notes = opts.notes ?? [];
  const gets: string[] = [];
  return {
    gets,
    listNotes: async (cursor, limit) => {
      const size = opts.pageSize ?? limit;
      const start = cursor === undefined ? 0 : Number(cursor);
      const page = notes.slice(start, start + size);
      const next = start + size < notes.length ? String(start + size) : null;
      return { data: [...page], nextCursor: next };
    },
    getNote: async (id) => {
      gets.push(id);
      const s = notes.find((x) => x.id === id);
      if (s === undefined) throw new ApiError('NOTE_NOT_FOUND', 404);
      const note: Note = {
        ...s,
        bodyRich: opts.bodies?.[id] ?? docOf(s.bodyPlain),
        links: [],
        createdAt: s.updatedAt,
        deletedAt: null,
      };
      return note;
    },
    listFolders: async () => ({ data: [...(opts.folders ?? [])] }),
    searchNotes: async (q) => {
      if (opts.searchFails !== undefined) throw opts.searchFails;
      return { data: notes.filter((s) => s.bodyPlain.includes(q)), nextCursor: null };
    },
    pendingIds: async () => ({
      notes: new Set(opts.pending?.notes ?? []),
      folders: new Set(opts.pending?.folders ?? []),
    }),
  };
}

describe('editClock', () => {
  it('is now, or 1 ms after the base when this clock is behind it', () => {
    expect(editClock(T0, null)).toBe(iso(T0));
    expect(editClock(T0, iso(T0 - 5))).toBe(iso(T0));
    expect(editClock(T0, iso(T0 + 60_000))).toBe(iso(T0 + 60_001));
  });

  it('is always later than its base (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 4e12 }),
        fc.integer({ min: 0, max: 4e12 }),
        (now, base) => {
          expect(Date.parse(editClock(now, iso(base)))).toBeGreaterThan(base);
        },
      ),
    );
  });
});

describe('saveNote', () => {
  it('creates nothing for an empty new note', async () => {
    const h = harness();
    expect(
      await saveNote(h.deps, ID(1), { title: '  ', doc: EMPTY_NOTE_DOC, folderId: null }),
    ).toEqual({
      kind: 'empty',
    });
    expect(h.queued).toEqual([]);
    expect(await h.store.get(ID(1))).toBeNull();
  });

  it('creates a note: stored here, queued with every field and a null base, outbox kicked', async () => {
    const h = harness();
    const doc = docOf('has/have + V3');
    const out = await saveNote(h.deps, ID(1), { title: ' Tense ', doc, folderId: ID(9) });
    expect(out.kind).toBe('saved');
    expect(h.queued).toEqual([
      {
        op: 'note.upsert',
        payload: {
          noteId: ID(1),
          body: {
            clientUpdatedAt: iso(T0),
            baseUpdatedAt: null,
            title: 'Tense',
            bodyRich: doc,
            bodyPlain: 'has/have + V3',
            folderId: ID(9),
          },
        },
      },
    ]);
    expect(await h.store.get(ID(1))).toMatchObject({
      title: 'Tense',
      bodyPlain: 'has/have + V3',
      bodyRich: JSON.stringify(doc),
      folderId: ID(9),
      clientUpdatedAt: iso(T0),
      deleted: false,
    });
    expect(h.kicks()).toBe(1);
  });

  it('sends only the fields that changed, based on the last clock it knew', async () => {
    const h = harness();
    const doc = docOf('one');
    await saveNote(h.deps, ID(1), { title: 'A', doc, folderId: null });
    h.tick(1000);
    expect(await saveNote(h.deps, ID(1), { title: 'A', doc, folderId: null })).toEqual({
      kind: 'unchanged',
    });
    await saveNote(h.deps, ID(1), { title: 'B', doc, folderId: null });
    h.tick(1000);
    await saveNote(h.deps, ID(1), { title: 'B', doc: docOf('two'), folderId: ID(5) });
    const bodies = h.queued.map((q) => q.payload.body);
    expect(bodies[1]).toEqual({
      clientUpdatedAt: iso(T0 + 1000),
      baseUpdatedAt: iso(T0),
      title: 'B',
    });
    expect(bodies[2]).toEqual({
      clientUpdatedAt: iso(T0 + 2000),
      baseUpdatedAt: iso(T0 + 1000),
      bodyRich: docOf('two'),
      bodyPlain: 'two',
      folderId: ID(5),
    });
  });

  it('refuses a body over the limits, and saves nothing', async () => {
    const h = harness();
    const doc = docOf('x'.repeat(NOTE_LIMITS.bodyPlainChars + 1));
    expect(await saveNote(h.deps, ID(1), { title: 't', doc, folderId: null })).toEqual({
      kind: 'too_long',
    });
    expect(h.queued).toEqual([]);
  });

  it('never sends a body it has not downloaded', async () => {
    const h = harness();
    await h.store.put({
      id: ID(1),
      folderId: null,
      title: 'old',
      bodyRich: null,
      bodyPlain: 'from another phone',
      clientUpdatedAt: iso(T0),
      sortAt: T0,
      deleted: false,
    });
    await saveNote(h.deps, ID(1), { title: 'new', doc: EMPTY_NOTE_DOC, folderId: null });
    expect(h.queued[0]?.payload.body).toEqual({
      clientUpdatedAt: iso(T0 + 1),
      baseUpdatedAt: iso(T0),
      title: 'new',
    });
    expect((await h.store.get(ID(1)))?.bodyPlain).toBe('from another phone');
  });

  it('queues nothing when the outbox refuses the entry', async () => {
    const h = harness();
    const deps: NotebookDeps = {
      ...h.deps,
      queue: async () => {
        throw new ApiError('VALIDATION_FAILED', 0);
      },
    };
    await expect(
      saveNote(deps, ID(1), { title: 't', doc: docOf('x'), folderId: null }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(await h.store.get(ID(1))).toBeNull();
  });
});

describe('deleteNote, folders', () => {
  it('soft-deletes here and queues the delete at a later clock', async () => {
    const h = harness();
    await saveNote(h.deps, ID(1), { title: 't', doc: docOf('x'), folderId: null });
    expect(await deleteNote(h.deps, ID(1))).toBe(true);
    expect(h.queued[1]).toEqual({
      op: 'note.delete',
      payload: { noteId: ID(1), body: { clientUpdatedAt: iso(T0 + 1) } },
    });
    expect(await h.store.list(undefined)).toEqual([]);
    expect(await deleteNote(h.deps, ID(1))).toBe(false);
    expect(await deleteNote(h.deps, ID(2))).toBe(false);
  });

  it('creates and renames a folder, and deleting it unfiles its notes', async () => {
    const h = harness();
    expect(await saveFolder(h.deps, null, '   ')).toBeNull();
    const folder = await saveFolder(h.deps, null, ' Grammar ');
    expect(folder).toMatchObject({ name: 'Grammar', ordinal: 0 });
    const id = folder?.id ?? '';
    await saveNote(h.deps, ID(1), { title: 't', doc: docOf('x'), folderId: id });
    expect(await saveFolder(h.deps, id, 'Grammar')).toEqual(folder);
    await saveFolder(h.deps, id, 'ব্যাকরণ');
    expect((await h.store.folders())[0]?.name).toBe('ব্যাকরণ');
    await deleteFolder(h.deps, id);
    expect(await h.store.folders()).toEqual([]);
    expect((await h.store.get(ID(1)))?.folderId).toBeNull();
    expect(h.queued.map((q) => q.op)).toEqual([
      'note_folder.upsert',
      'note.upsert',
      'note_folder.upsert',
      'note_folder.delete',
    ]);
  });
});

describe('pendingIdsOf', () => {
  it('reads note and folder ids from the outbox payloads', () => {
    const ids = pendingIdsOf([
      { operation: 'note.upsert', payload: JSON.stringify({ noteId: ID(1), body: {} }) },
      { operation: 'note.delete', payload: JSON.stringify({ noteId: ID(2), body: {} }) },
      { operation: 'note_folder.delete', payload: JSON.stringify({ folderId: ID(3) }) },
      { operation: 'quest.claim', payload: JSON.stringify({ noteId: ID(4) }) },
      { operation: 'note.upsert', payload: 'not json' },
      { operation: 'note.upsert', payload: 'null' },
    ]);
    expect([...ids.notes]).toEqual([ID(1), ID(2)]);
    expect([...ids.folders]).toEqual([ID(3)]);
  });
});

describe('pullNotebook', () => {
  it('copies the server down, then fetches the bodies of notes it lacks', async () => {
    const h = harness();
    const r = remote({
      notes: [summary(ID(1), 2), summary(ID(2), 1)],
      folders: [{ id: ID(7), name: 'F', ordinal: 0, createdAt: iso(T0) }],
    });
    const out = await pullNotebook(h.deps, r);
    expect(out).toEqual({ complete: true, updated: 2, removed: 0 });
    expect((await h.store.list(undefined)).map((n) => n.id)).toEqual([ID(1), ID(2)]);
    expect((await h.store.get(ID(1)))?.bodyRich).toBe(JSON.stringify(docOf('body 01')));
    expect(await h.store.folders()).toEqual([{ id: ID(7), name: 'F', ordinal: 0, createdAt: T0 }]);
    // A second catch-up with nothing changed downloads nothing again.
    r.gets.length = 0;
    expect(await pullNotebook(h.deps, r)).toEqual({ complete: true, updated: 0, removed: 0 });
    expect(r.gets).toEqual([]);
  });

  it('never overwrites an unsent edit, nor a newer copy', async () => {
    const h = harness();
    await saveNote(h.deps, ID(1), { title: 'mine, unsent', doc: docOf('mine'), folderId: null });
    h.tick(60_000);
    await saveNote(h.deps, ID(2), { title: 'mine, newer', doc: docOf('newer'), folderId: null });
    const r = remote({
      notes: [summary(ID(1), 5, { title: 'server' }), summary(ID(2), 0, { title: 'older' })],
      pending: { notes: [ID(1)] },
    });
    await pullNotebook(h.deps, r);
    expect((await h.store.get(ID(1)))?.title).toBe('mine, unsent');
    expect((await h.store.get(ID(2)))?.title).toBe('mine, newer');
  });

  it('removes a note gone from a complete list, unless it has unsent work', async () => {
    const h = harness();
    await saveNote(h.deps, ID(1), { title: 'gone elsewhere', doc: docOf('a'), folderId: null });
    await saveNote(h.deps, ID(2), { title: 'not sent yet', doc: docOf('b'), folderId: null });
    await h.store.putFolder({ id: ID(8), name: 'old', ordinal: 0, createdAt: T0 });
    await h.store.putFolder({ id: ID(9), name: 'new, unsent', ordinal: 0, createdAt: T0 });
    const out = await pullNotebook(
      h.deps,
      remote({ notes: [], pending: { notes: [ID(2)], folders: [ID(9)] } }),
    );
    expect(out.removed).toBe(1);
    expect(await h.store.get(ID(1))).toBeNull();
    expect(await h.store.get(ID(2))).not.toBeNull();
    expect((await h.store.folders()).map((f) => f.id)).toEqual([ID(9)]);
  });

  it('removes nothing when it could not read every page', async () => {
    const h = harness();
    await saveNote(h.deps, ID(99), { title: 'local only', doc: docOf('a'), folderId: null });
    const many = Array.from({ length: C.notebook.pullMaxPages + 1 }, (_, i) =>
      summary(ID(i + 1), i),
    );
    const out = await pullNotebook(h.deps, remote({ notes: many, pageSize: 1 }));
    expect(out.complete).toBe(false);
    expect(await h.store.get(ID(99))).not.toBeNull();
  });

  it('downloads at most bodyFetchMax bodies per catch-up', async () => {
    const h = harness();
    const many = Array.from({ length: C.notebook.bodyFetchMax + 3 }, (_, i) =>
      summary(ID(i + 1), i),
    );
    const r = remote({ notes: many });
    await pullNotebook(h.deps, r);
    expect(r.gets).toHaveLength(C.notebook.bodyFetchMax);
  });
});

describe('fetchBody / openNote', () => {
  it('reads a body that is not a NoteDoc as plain lines', async () => {
    const h = harness();
    const r = remote({
      notes: [summary(ID(1), 0, { bodyPlain: 'line 1\n\nline 3' })],
      bodies: { [ID(1)]: {} },
    });
    const note = await fetchBody(h.deps, r, ID(1));
    expect(note?.bodyRich).toBe(JSON.stringify(plainDoc('line 1\n\nline 3')));
  });

  it('returns null for a note the server no longer has, and rethrows other failures', async () => {
    const h = harness();
    expect(await fetchBody(h.deps, remote({}), ID(1))).toBeNull();
    const broken: NotebookRemote = {
      ...remote({}),
      getNote: async () => {
        throw new ApiError('NETWORK', 0);
      },
    };
    await expect(fetchBody(h.deps, broken, ID(1))).rejects.toBeInstanceOf(ApiError);
  });

  it('opens the local copy, a new note, a downloaded one, or nothing', async () => {
    const h = harness();
    const r = remote({ notes: [summary(ID(2), 0)] });
    expect(await openNote(h.deps, r, ID(1), true)).toEqual({ kind: 'new' });
    expect(await openNote(h.deps, r, ID(1), false)).toEqual({ kind: 'missing' });
    expect(await openNote(h.deps, r, ID(2), false)).toMatchObject({
      kind: 'note',
      note: { id: ID(2) },
    });
    await saveNote(h.deps, ID(3), { title: 't', doc: docOf('x'), folderId: null });
    expect(await openNote(h.deps, r, ID(3), false)).toMatchObject({
      kind: 'note',
      note: { id: ID(3) },
    });
    await deleteNote(h.deps, ID(3));
    expect(await openNote(h.deps, r, ID(3), false)).toEqual({ kind: 'missing' });
  });

  it('opens a not-downloaded note read-only when offline', async () => {
    const h = harness();
    await h.store.put({
      id: ID(1),
      folderId: null,
      title: 't',
      bodyRich: null,
      bodyPlain: 'p',
      clientUpdatedAt: iso(T0),
      sortAt: T0,
      deleted: false,
    });
    const offline: NotebookRemote = {
      ...remote({}),
      getNote: async () => {
        throw new ApiError('NETWORK', 0);
      },
    };
    expect(await openNote(h.deps, offline, ID(1), false)).toMatchObject({
      kind: 'note',
      note: { bodyRich: null },
    });
  });
});

describe('searchNotebook', () => {
  it('searches the device, and adds what only the server has', async () => {
    const h = harness();
    await saveNote(h.deps, ID(1), {
      title: 'Tense',
      doc: docOf('present perfect'),
      folderId: null,
    });
    const r = remote({
      notes: [
        summary(ID(1), 0, { bodyPlain: 'present perfect (old)' }),
        summary(ID(2), 9, { bodyPlain: 'present simple' }),
      ],
    });
    const out = await searchNotebook(h.deps, r, 'present');
    expect(out.source).toBe('server');
    expect(out.rows.map((x) => [x.id, x.bodyPlain])).toEqual([
      [ID(2), 'present simple'],
      [ID(1), 'present perfect'],
    ]);
  });

  it('falls back to the device offline, and rethrows a server refusal', async () => {
    const h = harness();
    await saveNote(h.deps, ID(1), { title: '', doc: docOf('আমি বাংলায় গান গাই'), folderId: null });
    const offline = await searchNotebook(
      h.deps,
      remote({ searchFails: new ApiError('TIMEOUT', 0) }),
      'বাংলা',
    );
    expect(offline).toMatchObject({ source: 'device', rows: [{ id: ID(1) }] });
    await expect(
      searchNotebook(h.deps, remote({ searchFails: new ApiError('INTERNAL', 500) }), 'x'),
    ).rejects.toBeInstanceOf(ApiError);
    expect(await searchNotebook(h.deps, remote({}), '   ')).toEqual({ rows: [], source: 'device' });
  });
});
