/**
 * The Notebook's SQLite store against a real SQLite engine (`node:sqlite`), with the
 * on-device migrations as written — the `outboxStore.sqlite.test.ts` harness. The Map
 * store is the reference: a property test checks the two agree.
 */
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { OfflineDb } from '../../offline/db/client';
import { migrations } from '../../offline/db/migrations';
import * as schema from '../../offline/db/schema';
import {
  likePattern,
  memoryNotebookStore,
  searchTerms,
  sqliteNotebookStore,
  type LocalNote,
  type NotebookStore,
} from '../store';

function open(): OfflineDb {
  const sqlite = new DatabaseSync(':memory:');
  for (const m of Object.values(migrations.migrations)) {
    for (const stmt of m.split('--> statement-breakpoint')) sqlite.exec(stmt);
  }
  const db = drizzle(
    async (sql, params, method) => {
      const stmt = sqlite.prepare(sql);
      stmt.setReturnArrays(true);
      if (method === 'run') {
        stmt.run(...(params as never[]));
        return { rows: [] };
      }
      const rows = stmt.all(...(params as never[])) as unknown as unknown[][];
      return { rows: method === 'get' ? (rows[0] ?? []) : rows } as { rows: unknown[] };
    },
    { schema },
  );
  return db as unknown as OfflineDb;
}

const ID = (n: number): string => `01932000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;

function note(n: number, patch: Partial<LocalNote> = {}): LocalNote {
  return {
    id: ID(n),
    folderId: null,
    title: `note ${n}`,
    bodyRich: '{"type":"doc","content":[{"type":"paragraph"}]}',
    bodyPlain: '',
    clientUpdatedAt: '2026-12-05T09:00:00.000Z',
    sortAt: n,
    deleted: false,
    ...patch,
  };
}

describe('searchTerms / likePattern', () => {
  it('splits a query into lower-cased words', () => {
    expect(searchTerms('  Present   PERFECT ')).toEqual(['present', 'perfect']);
    expect(searchTerms('   ')).toEqual([]);
    expect(searchTerms('গান  গাই')).toEqual(['গান', 'গাই']);
  });

  it('matches %, _ and \\ literally', () => {
    expect(likePattern('50%_a\\b')).toBe('%50\\%\\_a\\\\b%');
  });
});

describe('sqliteNotebookStore', () => {
  it('runs the migrations and lists notes newest first, by folder', async () => {
    const db = open();
    const s = sqliteNotebookStore(async () => db);
    await s.put(note(1, { folderId: ID(9) }));
    await s.put(note(3));
    await s.put(note(2, { deleted: true }));
    expect((await s.list(undefined)).map((r) => r.id)).toEqual([ID(3), ID(1)]);
    expect((await s.list(ID(9))).map((r) => r.id)).toEqual([ID(1)]);
    expect((await s.list(null)).map((r) => r.id)).toEqual([ID(3)]);
    expect(await s.get(ID(2))).toMatchObject({ deleted: true });
    expect((await s.clocks()).map((c) => c.id).sort()).toEqual([ID(1), ID(2), ID(3)]);
  });

  it('upserts by id, and removes, unfiles and orders folders', async () => {
    const db = open();
    const s = sqliteNotebookStore(async () => db);
    await s.put(note(1, { folderId: ID(9) }));
    await s.put(note(1, { folderId: ID(9), title: 'renamed', sortAt: 50 }));
    expect(await s.get(ID(1))).toMatchObject({ title: 'renamed', sortAt: 50 });
    await s.unfile(ID(9));
    expect((await s.get(ID(1)))?.folderId).toBeNull();
    await s.remove([ID(1)]);
    await s.remove([]);
    expect(await s.get(ID(1))).toBeNull();

    await s.putFolder({ id: ID(20), name: 'b', ordinal: 0, createdAt: 2 });
    await s.putFolder({ id: ID(21), name: 'a', ordinal: 0, createdAt: 1 });
    await s.putFolder({ id: ID(22), name: 'z', ordinal: 1, createdAt: 0 });
    await s.putFolder({ id: ID(20), name: 'b2', ordinal: 0, createdAt: 2 });
    expect((await s.folders()).map((f) => f.name)).toEqual(['a', 'b2', 'z']);
    await s.removeFolders([ID(21)]);
    await s.removeFolders([]);
    expect((await s.folders()).map((f) => f.name)).toEqual(['b2', 'z']);
  });

  it('finds fragments of Bangla and English, every word required, wildcards literal', async () => {
    const db = open();
    const s = sqliteNotebookStore(async () => db);
    await s.put(note(1, { title: 'কাল', bodyPlain: 'আমি বাংলায় গান গাই' }));
    await s.put(note(2, { title: 'Present Perfect', bodyPlain: 'has/have + V3' }));
    await s.put(note(3, { title: '100% sure', bodyPlain: 'a_b' }));
    await s.put(note(4, { title: 'deleted', bodyPlain: 'বাংলা', deleted: true }));
    const ids = async (q: string): Promise<string[]> =>
      (await s.search(searchTerms(q))).map((r) => r.id);
    expect(await ids('বাংলা')).toEqual([ID(1)]);
    expect(await ids('perfect V3')).toEqual([ID(2)]);
    expect(await ids('perfect গান')).toEqual([]);
    expect(await ids('%')).toEqual([ID(3)]);
    expect(await ids('_')).toEqual([ID(3)]);
    expect(await ids('0% s')).toEqual([ID(3)]);
  });

  it('agrees with the Map store on lists and searches (property)', async () => {
    const word = fc.constantFrom('গান', 'বাংলা', 'tense', 'Past', 'a_b', '50%');
    const noteArb = fc.record({
      n: fc.integer({ min: 1, max: 12 }),
      title: fc.option(word, { nil: null }),
      body: fc.array(word, { maxLength: 3 }).map((w) => w.join(' ')),
      folder: fc.option(fc.constantFrom(ID(90), ID(91)), { nil: null }),
      deleted: fc.boolean(),
      sortAt: fc.integer({ min: 0, max: 5 }),
    });
    await fc.assert(
      fc.asyncProperty(fc.array(noteArb, { maxLength: 10 }), word, async (notes, q) => {
        const db = open();
        const stores: NotebookStore[] = [
          sqliteNotebookStore(async () => db),
          memoryNotebookStore(),
        ];
        for (const st of stores) {
          for (const x of notes) {
            await st.put(
              note(x.n, {
                title: x.title,
                bodyPlain: x.body,
                folderId: x.folder,
                deleted: x.deleted,
                sortAt: x.sortAt,
              }),
            );
          }
        }
        const [a, b] = stores as [NotebookStore, NotebookStore];
        expect(await a.list(undefined)).toEqual(await b.list(undefined));
        expect(await a.list(ID(90))).toEqual(await b.list(ID(90)));
        expect(await a.search(searchTerms(q))).toEqual(await b.search(searchTerms(q)));
      }),
      { numRuns: 40 },
    );
  });
});
