/**
 * The syncing dot (T-032g, P108) is lit while `pendingOutboxCount() > 0`, and the hook
 * re-reads that count on every `onOutboxChange`. This runs the app's real outbox
 * adapters (`outboxSync.ts`) over a real SQLite engine (`node:sqlite`, the on-device
 * migrations) with the network and Expo modules stood in, to show the dot's life:
 * on from the moment offline work is queued, on through failed sends, and off as
 * soon as one batch reaches the server — which, with the radio back, is the first
 * request after reconnecting (`syncLoop.ts`). Founder phone pass, 2026-12-05: "after
 * turning off airplane mode I didn't find the syncing dot, however the data synced".
 */
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { C } from '@boro/learning-engine';
import type { SyncBatchRequest, SyncBatchResponse } from '@boro/schemas';
import { ApiError } from '../../api/errors';

const { postSyncBatch, holder } = vi.hoisted(() => ({
  postSyncBatch: vi.fn<(cfg: unknown, body: SyncBatchRequest) => Promise<SyncBatchResponse>>(),
  holder: { db: null as unknown },
}));
let n = 0;
vi.mock('expo-crypto', () => ({
  randomUUID: () => `01932000-0000-7000-8000-${(n++).toString(16).padStart(12, '0')}`,
}));
vi.mock('../../api/client', () => ({ postSyncBatch }));
vi.mock('../../api/config', () => ({
  apiConfig: () => ({}),
  installId: async () => '01932000-0000-7000-8000-0000000000e1',
}));
vi.mock('../../analytics/analytics', () => ({ analytics: { emit: () => undefined } }));
vi.mock('../db/client', () => ({ offlineDb: async () => holder.db }));

import { migrations } from '../db/migrations';
import * as schema from '../db/schema';
import { onOutboxChange, pendingOutboxCount, queueOffline, syncOutbox } from '../outboxSync';

function freshDb(): unknown {
  const sqlite = new DatabaseSync(':memory:');
  for (const m of Object.values(migrations.migrations)) {
    for (const stmt of m.split('--> statement-breakpoint')) sqlite.exec(stmt);
  }
  return drizzle(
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
}

const applied = async (_: unknown, body: SyncBatchRequest): Promise<SyncBatchResponse> => ({
  results: body.entries.map((e) => ({ key: e.key, status: 'applied' as const })),
  authoritative: { xpTotal: 10, pearls: 0, streakLength: 1, activeTreeGp: 8 },
  serverTime: new Date().toISOString(),
});

const claim = () =>
  queueOffline(
    'quest.claim',
    { body: { clientTs: new Date().toISOString(), tzOffsetMinutes: 360 } },
    360,
  );

describe('the syncing dot over the real outbox', () => {
  beforeEach(() => {
    holder.db = freshDb();
    postSyncBatch.mockReset();
    // Only the clock: a failed send backs off, and the next try waits for it (P100).
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is lit from the moment offline work is queued, and the screen is told', async () => {
    const changed = vi.fn();
    const off = onOutboxChange(changed);
    expect(await pendingOutboxCount()).toBe(0);
    await claim();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(await pendingOutboxCount()).toBe(1);
    off();
  });

  it('stays lit while the radio is off, and goes out at the first batch that lands', async () => {
    await claim();
    await claim();
    const changed = vi.fn();
    const off = onOutboxChange(changed);

    postSyncBatch.mockRejectedValue(new ApiError('NETWORK', 0));
    await syncOutbox();
    expect(await pendingOutboxCount()).toBe(2);

    // The radio is back and the backoff has passed: the next sync sends.
    vi.setSystemTime(Date.now() + C.sync.backoffMaxMs);
    postSyncBatch.mockImplementation(applied);
    await syncOutbox();
    expect(await pendingOutboxCount()).toBe(0);
    // Every sync, failed or not, tells the hook to re-read the count.
    expect(changed).toHaveBeenCalledTimes(2);
    off();
  });
});
