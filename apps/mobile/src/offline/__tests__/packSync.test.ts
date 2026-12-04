import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { C } from '@boro/learning-engine';
import type { LessonPackManifest } from '@boro/schemas';
import { ApiError } from '../../api/errors';
import { pathOf } from '../../api/request';
import { memoryPackStore, type StoredPackMeta } from '../packStore';
import {
  openUnitPack,
  packsToPrune,
  prunePacks,
  removePack,
  syncUnitPack,
  type PackDeps,
} from '../packSync';

const UNIT = '01932000-0000-7000-8000-0000000000c1';
const LESSON = '01932000-0000-7000-8000-0000000000a1';
const ITEM = '01932000-0000-7000-8000-0000000000b1';
const DAY = 86_400_000;
const T0 = Date.parse('2026-12-01T00:00:00Z');

const sha = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

function packBody(packId: string, version = 1): string {
  return JSON.stringify({
    packId,
    unitId: UNIT,
    version,
    lessons: [
      {
        lessonId: LESSON,
        lessonVersionId: '01932000-0000-7000-8000-0000000000d1',
        version: 1,
        ordinal: 1,
        kind: 'lesson',
        title: { bn: 'পাঠ', en: 'Lesson' },
        items: [
          {
            itemId: ITEM,
            ordinal: 1,
            exercise: {
              id: ITEM,
              type: 'mcq_text',
              skillKey: 'vocabulary',
              prompt: { bn: 'প্রশ্ন', en: 'Question' },
              options: [
                { id: 'a', text: 'right' },
                { id: 'b', text: 'wrong' },
                { id: 'c', text: 'also wrong' },
              ],
            },
            answerKey: { exerciseId: ITEM, type: 'mcq_text', correct: 'a', alternates: [] },
            wordId: null,
            senseId: null,
            skillId: null,
          },
        ],
      },
    ],
  });
}

interface Server {
  manifest: LessonPackManifest;
  body: string;
  bodyFetches: number;
}

function server(packId: string, version = 1, tamper?: (b: string) => string): Server {
  const body = packBody(packId, version);
  return {
    body: tamper === undefined ? body : tamper(body),
    bodyFetches: 0,
    manifest: {
      packId,
      unitId: UNIT,
      version,
      lessonIds: [LESSON],
      sizeBytes: Buffer.byteLength(body, 'utf8'),
      sha256: sha(body),
      audioAssetCount: 0,
      url: `https://api.example/v1/learn/units/${UNIT}/packs/${packId}`,
      expiresAt: '2026-12-01T01:00:00Z',
    },
  };
}

function setup(srv: Server, now = T0) {
  const events: { name: string; props: unknown }[] = [];
  const store = memoryPackStore();
  let clock = now;
  const deps: PackDeps = {
    store,
    fetchManifest: async () => srv.manifest,
    fetchBody: async () => {
      srv.bodyFetches += 1;
      return srv.body;
    },
    sha256: async (t) => sha(t),
    now: () => clock,
    emit: (name, props) => {
      events.push({ name, props });
    },
  };
  return { deps, store, events, setNow: (ms: number) => (clock = ms) };
}

const P1 = '01932000-0000-5000-8000-000000000001';
const P2 = '01932000-0000-5000-8000-000000000002';

describe('syncUnitPack — 05 §8.4, P96', () => {
  it('downloads, verifies and stores a pack the device does not have', async () => {
    const srv = server(P1);
    const { deps, store, events } = setup(srv);
    const r = await syncUnitPack(UNIT, deps);
    expect(r).toMatchObject({ kind: 'downloaded', replaced: false });
    const stored = await store.get(UNIT);
    expect(stored?.body).toBe(srv.body);
    expect(stored).toMatchObject({ packId: P1, downloadedAt: T0, pinned: false });
    expect(events).toEqual([
      {
        name: 'offline.pack_downloaded',
        props: { sizeBytes: srv.manifest.sizeBytes, version: 1, replaced: false },
      },
    ]);
  });

  it('does not download again while the hash matches', async () => {
    const srv = server(P1);
    const { deps } = setup(srv);
    await syncUnitPack(UNIT, deps);
    const again = await syncUnitPack(UNIT, deps);
    expect(again.kind).toBe('up_to_date');
    expect(srv.bodyFetches).toBe(1);
  });

  it('never stores a body whose SHA-256 is not the manifest`s, and keeps the old pack', async () => {
    const { deps, store } = setup(server(P1));
    await syncUnitPack(UNIT, deps);
    const bad = server(P2, 2, (b) => b.replace('right', 'Right'));
    const second = setup(bad);
    const deps2: PackDeps = { ...second.deps, store };
    await expect(syncUnitPack(UNIT, deps2)).rejects.toEqual(
      new ApiError('CONTENT_PACK_CHECKSUM_MISMATCH', 0),
    );
    expect((await store.get(UNIT))?.packId).toBe(P1);
    expect(second.events).toEqual([
      { name: 'offline.pack_rejected', props: { reason: 'checksum' } },
    ]);
  });

  it('refuses a body that hashes right but is not the pack the manifest named', async () => {
    const srv = server(P1);
    srv.manifest = { ...srv.manifest, packId: P2 };
    const { deps, store, events } = setup(srv);
    await expect(syncUnitPack(UNIT, deps)).rejects.toBeInstanceOf(ApiError);
    expect(await store.get(UNIT)).toBeNull();
    expect(events[0]).toEqual({ name: 'offline.pack_rejected', props: { reason: 'contract' } });
  });

  it('replaces an old version, keeping when it was last opened', async () => {
    const { deps, store, setNow } = setup(server(P1));
    await syncUnitPack(UNIT, deps);
    await store.markOpened(UNIT, T0 + DAY);
    setNow(T0 + 2 * DAY);
    const next = setup(server(P2, 2));
    const r = await syncUnitPack(UNIT, { ...next.deps, store, now: () => T0 + 2 * DAY });
    expect(r).toMatchObject({ kind: 'downloaded', replaced: true });
    expect(await store.get(UNIT)).toMatchObject({
      packId: P2,
      version: 2,
      lastOpenedAt: T0 + DAY,
      downloadedAt: T0 + 2 * DAY,
    });
  });
});

describe('openUnitPack', () => {
  it('returns the parsed pack and records the open', async () => {
    const { deps, store, setNow } = setup(server(P1));
    await syncUnitPack(UNIT, deps);
    setNow(T0 + 5 * DAY);
    const content = await openUnitPack(UNIT, deps);
    expect(content?.lessons[0]?.items[0]?.answerKey.correct).toBe('a');
    expect((await store.get(UNIT))?.lastOpenedAt).toBe(T0 + 5 * DAY);
  });

  it('treats a pack that no longer verifies as not downloaded, and removes it', async () => {
    const { deps, store, events } = setup(server(P1));
    await syncUnitPack(UNIT, deps);
    const stored = await store.get(UNIT);
    if (stored === null) throw new Error('not stored');
    await store.put({ ...stored, body: stored.body.replace('wrong', 'w r o n g') });
    expect(await openUnitPack(UNIT, deps)).toBeNull();
    expect(await store.get(UNIT)).toBeNull();
    expect(events.at(-1)).toEqual({ name: 'offline.pack_rejected', props: { reason: 'corrupt' } });
  });

  it('is null for a unit never downloaded', async () => {
    const { deps } = setup(server(P1));
    expect(await openUnitPack(UNIT, deps)).toBeNull();
  });
});

describe('pruning — 03 PA-6, P97', () => {
  const limit = C.offline.packPruneAfterDays * DAY;
  const meta = (over: Partial<StoredPackMeta>): StoredPackMeta => ({
    unitId: UNIT,
    packId: P1,
    sha256: 'x',
    version: 1,
    sizeBytes: 1,
    downloadedAt: T0,
    lastOpenedAt: null,
    pinned: false,
    ...over,
  });

  it('prunes a pack idle past the limit, counting from the last open', () => {
    const now = T0 + limit + 1;
    expect(packsToPrune([meta({})], now)).toEqual([UNIT]);
    expect(packsToPrune([meta({})], T0 + limit)).toEqual([]);
    expect(packsToPrune([meta({ lastOpenedAt: T0 + DAY })], now)).toEqual([]);
  });

  it('prunes a pack pinned before P109 too: the pin no longer exists', () => {
    expect(packsToPrune([meta({ pinned: true })], T0 + limit + 1)).toEqual([UNIT]);
  });

  it('removes only the idle ones and reports how many', async () => {
    const { deps, store, setNow, events } = setup(server(P1));
    await syncUnitPack(UNIT, deps);
    setNow(T0 + limit + 1);
    expect(await prunePacks(deps)).toEqual([UNIT]);
    expect(await store.list()).toEqual([]);
    expect(events.at(-1)).toEqual({ name: 'offline.pack_pruned', props: { count: 1 } });
    expect(await prunePacks(deps)).toEqual([]);
  });
});

describe('removePack — P109', () => {
  it('removes the stored pack and reports the space it freed', async () => {
    const { deps, store, events } = setup(server(P1));
    await syncUnitPack(UNIT, deps);
    const sizeBytes = (await store.list())[0]?.sizeBytes;
    await removePack(UNIT, deps);
    expect(await store.list()).toEqual([]);
    expect(await openUnitPack(UNIT, deps)).toBeNull();
    expect(events.at(-1)).toEqual({ name: 'offline.pack_removed', props: { sizeBytes } });
  });

  it('is a no-op, with no event, for a unit not on the device', async () => {
    const { deps, events } = setup(server(P1));
    await removePack(UNIT, deps);
    expect(events).toEqual([]);
  });
});

describe('pathOf', () => {
  it('keeps only the path and query of an absolute URL', () => {
    expect(pathOf('https://api.example:3000/v1/learn/units/u/packs/p')).toBe(
      '/v1/learn/units/u/packs/p',
    );
    expect(pathOf('http://10.0.2.2:3000/v1/x?y=1')).toBe('/v1/x?y=1');
    expect(pathOf('/v1/already')).toBe('/v1/already');
  });
});
