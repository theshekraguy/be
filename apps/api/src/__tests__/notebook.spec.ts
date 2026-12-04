import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { NOTE_CLOCK_FIELDS, systemClock } from '@boro/learning-engine';
import {
  AuthResponse,
  DeleteNoteFolderResponse,
  NOTE_FIELDS,
  Note,
  NoteFolder,
  NoteFolderListResponse,
  NoteListResponse,
  NoteRevisionListResponse,
  NoteWriteResponse,
  Problem,
  SyncBatchResponse,
  type OutboxEntry,
} from '@boro/schemas';
import { createDb, seedMvp, type Database } from '@boro/db';
import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { IdempotencyInterceptor } from '../common/interceptors/idempotency.interceptor.js';
import { MemoryIdempotencyStore } from '../common/interceptors/memory-idempotency.store.js';
import { AuthController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { LearnService } from '../modules/learn/learn.service.js';
import { MyWordsService } from '../modules/my-words/my-words.service.js';
import { NotebookController } from '../modules/notebook/notebook.controller.js';
import { NotebookService } from '../modules/notebook/notebook.service.js';
import { NOTEBOOK_SERVICE } from '../modules/notebook/notebook.tokens.js';
import { QuestsService } from '../modules/quests/quests.service.js';
import { GradeService } from '../modules/review/grade.service.js';
import { SyncController } from '../modules/sync/sync.controller.js';
import { SyncService } from '../modules/sync/sync.service.js';
import { SYNC_SERVICE } from '../modules/sync/sync.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/**
 * T-047a against a real Postgres: every Notebook endpoint (`03 RV-7`, `06 §7.6`, AQ36),
 * owner scoping (another learner's note is a 404, never a 403), field-level
 * last-writer-wins with the loser kept (`05 §8.3`), and the four offline operations
 * through `POST /v1/sync/batch`, replayed without a second write.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('notebook.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

const T0 = Date.UTC(2026, 11, 4, 9, 0, 0);
const at = (minutes: number): string => new Date(T0 + minutes * 60_000).toISOString();
/** A one-paragraph note in the DBQ14 format (`NoteDoc`). */
const doc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

describeDb('T-047a · the Notebook API', () => {
  let db: Database;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 4 });
    await seedMvp(db);
    const clock = systemClock(() => Date.now());
    @Module({
      controllers: [AuthController, NotebookController, SyncController],
      providers: [
        {
          provide: AUTH_SERVICE,
          useFactory: (): AuthService =>
            new AuthService(
              db,
              clock,
              createTokenIssuer({ privateKeyPem: TEST_PRIVATE_KEY_PEM, accessTtlSeconds: 900 }),
              null,
              { refreshTtlSeconds: 90 * 24 * 3600 },
            ),
        },
        {
          provide: NOTEBOOK_SERVICE,
          useFactory: (): NotebookService => new NotebookService(db, clock),
        },
        { provide: MemoryIdempotencyStore, useFactory: () => new MemoryIdempotencyStore() },
        {
          provide: SYNC_SERVICE,
          useFactory: (
            store: MemoryIdempotencyStore,
            notebook: NotebookService,
            auth: AuthService,
          ): SyncService =>
            new SyncService(
              db,
              store,
              new LearnService(db, clock),
              new GradeService(db, clock),
              new QuestsService(db, clock),
              notebook,
              new MyWordsService(db, clock),
              auth,
              clock,
            ),
          inject: [MemoryIdempotencyStore, NOTEBOOK_SERVICE, AUTH_SERVICE],
        },
        AuthGuard,
        OptionalAuthGuard,
        {
          provide: APP_INTERCEPTOR,
          useFactory: (store: MemoryIdempotencyStore): IdempotencyInterceptor =>
            new IdempotencyInterceptor(store),
          inject: [MemoryIdempotencyStore],
        },
      ],
    })
    class TestModule {}
    const moduleRef = await Test.createTestingModule({ imports: [TestModule] }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalFilters(new ProblemFilter('https://boroeilish.com/problems'));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  let ip = 0;
  async function guest(): Promise<string> {
    ip += 1;
    const g = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: `10.47.${(ip >> 8) & 255}.${ip & 255}`,
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    return AuthResponse.parse(g.json()).tokens.accessToken;
  }

  type Method = 'GET' | 'PUT' | 'DELETE' | 'POST';
  function call(method: Method, url: string, token: string, payload?: unknown, key?: string) {
    return app.inject({
      method,
      url,
      headers: {
        authorization: `Bearer ${token}`,
        ...(payload !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(method !== 'GET' ? { 'idempotency-key': key ?? randomUUID() } : {}),
      },
      ...(payload !== undefined ? { payload: payload as Record<string, unknown> } : {}),
    });
  }

  async function putNote(token: string, id: string, body: Record<string, unknown>, key?: string) {
    const res = await call('PUT', `/v1/notes/${id}`, token, body, key);
    expect(res.statusCode, res.body).toBe(200);
    return NoteWriteResponse.parse(res.json());
  }

  const create = (title: string, text: string, minute = 0) => ({
    clientUpdatedAt: at(minute),
    baseUpdatedAt: null,
    title,
    bodyRich: doc(text),
    bodyPlain: text,
  });

  function problemCode(res: { json: () => unknown }): string {
    return Problem.parse(res.json()).code;
  }

  it('creates a note under the device id and reads it back whole', async () => {
    const token = await guest();
    const id = randomUUID();
    const word = { entityType: 'word', entityId: randomUUID() };
    const written = await putNote(token, id, {
      ...create('Present perfect', 'has/have + V3'),
      pinned: true,
      links: [word, word],
    });
    expect(written.superseded).toEqual([]);
    expect(written.revisionId).toBeNull();
    expect(written.note).toMatchObject({
      id,
      title: 'Present perfect',
      bodyPlain: 'has/have + V3',
      pinned: true,
      links: [word],
      folderId: null,
      clientUpdatedAt: at(0),
      deletedAt: null,
    });

    const res = await call('GET', `/v1/notes/${id}`, token);
    expect(res.statusCode, res.body).toBe(200);
    expect(Note.parse(res.json())).toEqual(written.note);
  });

  it("another learner's note is a 404 on every route — never a 403", async () => {
    const owner = await guest();
    const other = await guest();
    const id = randomUUID();
    await putNote(owner, id, create('private', 'my own words'));

    const reads = [
      await call('GET', `/v1/notes/${id}`, other),
      await call('GET', `/v1/notes/${id}/revisions`, other),
      await call('PUT', `/v1/notes/${id}`, other, create('hijack', 'x', 1)),
      await call('DELETE', `/v1/notes/${id}`, other, { clientUpdatedAt: at(2) }),
    ];
    for (const res of reads) {
      expect(res.statusCode, res.body).toBe(404);
      expect(problemCode(res)).toBe('NOTE_NOT_FOUND');
    }
    // Nor does it show up in their list or search.
    const list = NoteListResponse.parse((await call('GET', '/v1/notes', other)).json());
    expect(list.data).toEqual([]);
    const found = NoteListResponse.parse(
      (await call('GET', '/v1/notes/search?q=words', other)).json(),
    );
    expect(found.data).toEqual([]);
    // And the owner's note is untouched.
    const mine = Note.parse((await call('GET', `/v1/notes/${id}`, owner)).json());
    expect(mine.title).toBe('private');
  });

  it('requires an Idempotency-Key on every mutation and replays a retry', async () => {
    const token = await guest();
    const id = randomUUID();
    const noKey = await app.inject({
      method: 'PUT',
      url: `/v1/notes/${id}`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: create('t', 'b'),
    });
    expect(noKey.statusCode).toBe(400);
    expect(problemCode(noKey)).toBe('IDEMPOTENCY_KEY_REQUIRED');

    const key = randomUUID();
    const first = await putNote(token, id, create('t', 'b'), key);
    const retry = await putNote(token, id, create('t', 'b'), key);
    expect(retry).toEqual(first);
    const reused = await call('PUT', `/v1/notes/${id}`, token, create('other', 'b'), key);
    expect(reused.statusCode).toBe(422);
    expect(problemCode(reused)).toBe('IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY');
  });

  it('validates the body, the id and the cursor', async () => {
    const token = await guest();
    const half = await call('PUT', `/v1/notes/${randomUUID()}`, token, {
      clientUpdatedAt: at(0),
      baseUpdatedAt: null,
      bodyRich: doc('x'),
    });
    expect(half.statusCode).toBe(422);
    // DBQ14: a body outside the NoteDoc subset is refused, not stored as given.
    for (const bodyRich of [{}, { type: 'doc', content: [{ type: 'paragraph', text: 'x' }] }]) {
      const offSubset = await call('PUT', `/v1/notes/${randomUUID()}`, token, {
        clientUpdatedAt: at(0),
        baseUpdatedAt: null,
        bodyRich,
        bodyPlain: 'x',
      });
      expect(offSubset.statusCode, JSON.stringify(bodyRich)).toBe(422);
      expect(problemCode(offSubset)).toBe('VALIDATION_FAILED');
    }
    const badId = await call('GET', '/v1/notes/not-a-uuid', token);
    expect(badId.statusCode).toBe(422);
    const badCursor = await call('GET', '/v1/notes?cursor=nope', token);
    expect(badCursor.statusCode).toBe(422);
    expect(problemCode(badCursor)).toBe('VALIDATION_FAILED');
    const emptyQ = await call('GET', '/v1/notes/search?q=%20', token);
    expect(emptyQ.statusCode).toBe(422);
  });

  it('merges two devices field by field and keeps the losing body as a revision', async () => {
    const token = await guest();
    const id = randomUUID();
    await putNote(token, id, create('Tense', 'v1'));

    // Device A renames at +5; device B, still on version +0, rewrites the body at +3.
    await putNote(token, id, { clientUpdatedAt: at(5), baseUpdatedAt: at(0), title: 'Tenses' });
    const b = await putNote(token, id, {
      clientUpdatedAt: at(3),
      baseUpdatedAt: at(0),
      bodyRich: doc('v2 from B'),
      bodyPlain: 'v2 from B',
    });
    expect(b.note.title).toBe('Tenses');
    expect(b.note.bodyPlain).toBe('v2 from B');
    expect(b.note.clientUpdatedAt).toBe(at(5));
    expect(b.revisionId).toBeNull();

    // Device C edited the body at +2 without seeing B's: it loses, and is kept.
    const c = await putNote(token, id, {
      clientUpdatedAt: at(2),
      baseUpdatedAt: at(0),
      bodyRich: doc('v2 from C'),
      bodyPlain: 'v2 from C',
      pinned: true,
    });
    expect(c.superseded).toEqual(['body']);
    expect(c.note.bodyPlain).toBe('v2 from B');
    expect(c.note.pinned).toBe(true);
    expect(c.revisionId).not.toBeNull();

    const revs = await call('GET', `/v1/notes/${id}/revisions?limit=1`, token);
    expect(revs.statusCode, revs.body).toBe(200);
    const page = NoteRevisionListResponse.parse(revs.json());
    expect(page.data).toEqual([
      expect.objectContaining({
        id: c.revisionId,
        bodyRich: doc('v2 from C'),
        reason: 'sync_conflict',
      }),
    ]);
    expect(page.nextCursor).toBeNull();
  });

  it('lists newest-updated first with a cursor, by folder, and searches Bangla and English', async () => {
    const token = await guest();
    const folderId = randomUUID();
    const f = await call('PUT', `/v1/notes/folders/${folderId}`, token, { name: 'ব্যাকরণ' });
    expect(f.statusCode, f.body).toBe(200);

    const a = randomUUID();
    const b = randomUUID();
    const c = randomUUID();
    await putNote(token, a, create('কাল', 'আমি বাংলায় গান গাই'));
    await putNote(token, b, { ...create('Articles', 'a / an / the'), folderId });
    await putNote(token, c, create('Prepositions', 'in, on, at'));

    const p1 = NoteListResponse.parse((await call('GET', '/v1/notes?limit=2', token)).json());
    expect(p1.data.map((n) => n.id)).toEqual([c, b]);
    expect(p1.nextCursor).not.toBeNull();
    const p2 = NoteListResponse.parse(
      (await call('GET', `/v1/notes?limit=2&cursor=${p1.nextCursor ?? ''}`, token)).json(),
    );
    expect(p2.data.map((n) => n.id)).toEqual([a]);
    expect(p2.nextCursor).toBeNull();

    const inFolder = NoteListResponse.parse(
      (await call('GET', `/v1/notes?folderId=${folderId}`, token)).json(),
    );
    expect(inFolder.data.map((n) => n.id)).toEqual([b]);

    const search = async (q: string) =>
      NoteListResponse.parse(
        (await call('GET', `/v1/notes/search?q=${encodeURIComponent(q)}`, token)).json(),
      ).data.map((n) => n.id);
    expect(await search('গান')).toEqual([a]);
    expect(await search('বাংলা')).toEqual([a]);
    expect(await search('PREPOSITIONS')).toEqual([c]);
    expect(await search('the')).toEqual([b]);
    const paged = NoteListResponse.parse(
      (await call('GET', '/v1/notes/search?q=a&limit=1', token)).json(),
    );
    expect(paged.data).toHaveLength(1);
    expect(paged.nextCursor).not.toBeNull();
  });

  it('creates, renames, lists and deletes folders; notes fall back to no folder', async () => {
    const token = await guest();
    const other = await guest();
    const one = randomUUID();
    const two = randomUUID();
    const created = NoteFolder.parse(
      (await call('PUT', `/v1/notes/folders/${one}`, token, { name: 'Words', ordinal: 1 })).json(),
    );
    expect(created).toMatchObject({ id: one, name: 'Words', ordinal: 1 });
    await call('PUT', `/v1/notes/folders/${two}`, token, { name: 'Grammar' });
    const renamed = NoteFolder.parse(
      (await call('PUT', `/v1/notes/folders/${one}`, token, { name: 'শব্দ' })).json(),
    );
    expect(renamed).toMatchObject({ name: 'শব্দ', ordinal: 1 });

    const list = NoteFolderListResponse.parse(
      (await call('GET', '/v1/notes/folders', token)).json(),
    );
    expect(list.data.map((x) => x.id)).toEqual([two, one]);

    // Someone else's folder: 404 to them, and filing a note under it files it nowhere.
    const theirs = await call('PUT', `/v1/notes/folders/${one}`, other, { name: 'mine' });
    expect(theirs.statusCode).toBe(404);
    expect(problemCode(theirs)).toBe('NOTE_FOLDER_NOT_FOUND');
    const smuggled = await putNote(other, randomUUID(), { ...create('x', 'y'), folderId: one });
    expect(smuggled.note.folderId).toBeNull();

    const noteId = randomUUID();
    await putNote(token, noteId, { ...create('in folder', 'z'), folderId: one });
    const del = await call('DELETE', `/v1/notes/folders/${one}`, token);
    expect(del.statusCode, del.body).toBe(200);
    expect(DeleteNoteFolderResponse.parse(del.json())).toEqual({ folderId: one });
    const again = await call('DELETE', `/v1/notes/folders/${one}`, token);
    expect(again.statusCode).toBe(404);
    const note = Note.parse((await call('GET', `/v1/notes/${noteId}`, token)).json());
    expect(note.folderId).toBeNull();
  });

  it('soft-deletes; an older edit leaves it deleted, a newer one brings it back', async () => {
    const token = await guest();
    const id = randomUUID();
    await putNote(token, id, create('gone soon', 'text'));
    const del = await call('DELETE', `/v1/notes/${id}`, token, { clientUpdatedAt: at(5) });
    expect(del.statusCode, del.body).toBe(200);
    expect(NoteWriteResponse.parse(del.json()).note.deletedAt).not.toBeNull();
    expect((await call('GET', `/v1/notes/${id}`, token)).statusCode).toBe(404);
    expect((await call('GET', `/v1/notes/${id}/revisions`, token)).statusCode).toBe(404);

    const stale = await putNote(token, id, {
      clientUpdatedAt: at(4),
      baseUpdatedAt: at(0),
      title: 'edited before the delete',
    });
    expect(stale.note.deletedAt).not.toBeNull();
    expect((await call('GET', `/v1/notes/${id}`, token)).statusCode).toBe(404);

    const later = await putNote(token, id, {
      clientUpdatedAt: at(6),
      baseUpdatedAt: at(0),
      title: 'edited after the delete',
    });
    expect(later.note.deletedAt).toBeNull();
    expect((await call('GET', `/v1/notes/${id}`, token)).statusCode).toBe(200);

    const missing = await call('DELETE', `/v1/notes/${randomUUID()}`, token, {
      clientUpdatedAt: at(1),
    });
    expect(missing.statusCode).toBe(404);
  });

  describe('offline, through POST /v1/sync/batch', () => {
    const entry = (
      operation: OutboxEntry['operation'],
      clientTs: string,
      payload: unknown,
      key: string = randomUUID(),
    ): OutboxEntry => ({
      key,
      operation,
      clientTs,
      tzOffsetMinutes: 360,
      deviceInstallId: '00000000-0000-4000-8000-0000000000bb',
      payload,
    });

    async function batch(token: string, entries: OutboxEntry[]) {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/sync/batch',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        payload: { entries },
      });
      expect(res.statusCode, res.body).toBe(200);
      return SyncBatchResponse.parse(res.json());
    }

    it('replays folder and note writes made offline, in order, and a replay writes nothing', async () => {
      const token = await guest();
      const folderId = randomUUID();
      const keep = randomUUID();
      const drop = randomUUID();
      const entries = [
        entry('note_folder.upsert', at(1), { folderId, body: { name: 'অফলাইন' } }),
        entry('note.upsert', at(2), {
          noteId: keep,
          body: { ...create('kept', 'offline text', 2), folderId },
        }),
        entry('note.upsert', at(3), { noteId: drop, body: create('dropped', 'bye', 3) }),
        entry('note.delete', at(4), { noteId: drop, body: { clientUpdatedAt: at(4) } }),
      ];
      const first = await batch(token, entries);
      expect(first.results.map((r) => r.status)).toEqual([
        'applied',
        'applied',
        'applied',
        'applied',
      ]);

      const kept = Note.parse((await call('GET', `/v1/notes/${keep}`, token)).json());
      expect(kept).toMatchObject({ folderId, title: 'kept', clientUpdatedAt: at(2) });
      expect((await call('GET', `/v1/notes/${drop}`, token)).statusCode).toBe(404);

      const again = await batch(token, entries);
      expect(again.results.map((r) => r.status)).toEqual([
        'replayed',
        'replayed',
        'replayed',
        'replayed',
      ]);
      const after = Note.parse((await call('GET', `/v1/notes/${keep}`, token)).json());
      expect(after.updatedAt).toBe(kept.updatedAt);

      // The folder delete, then a replay of it.
      const delFolder = entry('note_folder.delete', at(5), { folderId });
      expect((await batch(token, [delFolder])).results[0]?.status).toBe('applied');
      expect((await batch(token, [delFolder])).results[0]?.status).toBe('replayed');
      const unfiled = Note.parse((await call('GET', `/v1/notes/${keep}`, token)).json());
      expect(unfiled.folderId).toBeNull();
    });

    it('an entry already sent online comes back replayed, under the online PUT scope', async () => {
      const token = await guest();
      const id = randomUUID();
      const key = randomUUID();
      const body = create('online first', 'sent while the radio was on');
      const online = await putNote(token, id, body, key);
      const res = await batch(token, [entry('note.upsert', at(0), { noteId: id, body }, key)]);
      expect(res.results[0]).toEqual({ key, status: 'replayed', result: online });
    });

    it("rejects another learner's note or folder without saying whose", async () => {
      const owner = await guest();
      const other = await guest();
      const id = randomUUID();
      const folderId = randomUUID();
      await putNote(owner, id, create('mine', 'mine'));
      await call('PUT', `/v1/notes/folders/${folderId}`, owner, { name: 'mine' });
      const res = await batch(other, [
        entry('note.upsert', at(1), { noteId: id, body: create('theirs', 'x', 1) }),
        entry('note.delete', at(2), { noteId: id, body: { clientUpdatedAt: at(2) } }),
        entry('note_folder.upsert', at(3), { folderId, body: { name: 'x' } }),
        entry('note_folder.delete', at(4), { folderId }),
        entry('note.upsert', at(5), { noteId: id, body: { title: 'no clock' } }),
      ]);
      expect(res.results.map((r) => [r.status, r.code])).toEqual([
        ['rejected', 'NOTE_NOT_FOUND'],
        ['rejected', 'NOTE_NOT_FOUND'],
        ['rejected', 'NOTE_FOLDER_NOT_FOUND'],
        ['rejected', 'NOTE_FOLDER_NOT_FOUND'],
        ['rejected', 'VALIDATION_FAILED'],
      ]);
    });
  });

  it('names the same last-writer-wins fields in the contract and the engine (CLAUDE.md §3.5)', () => {
    expect([...NOTE_FIELDS]).toEqual([...NOTE_CLOCK_FIELDS]);
  });
});
