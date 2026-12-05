/**
 * The app's real outbox dependencies — the Expo, SQLite and network adapters
 * `outbox.ts` takes as arguments. Screens and the sync loop call these; tests call
 * `outbox.ts` with fakes.
 */
import { randomUUID } from 'expo-crypto';
import { analytics } from '../analytics/analytics';
import { postSyncBatch } from '../api/client';
import { apiConfig, installId } from '../api/config';
import { offlineDb } from './db/client';
import {
  drain,
  enqueue,
  singleFlight,
  type OutboxDeps,
  type QueueableOperation,
  type QueuedPayload,
} from './outbox';
import { sqliteOutboxStore, type OutboxRow } from './outboxStore';

function deps(): OutboxDeps {
  const cfg = apiConfig();
  return {
    store: sqliteOutboxStore(offlineDb),
    send: (body) => postSyncBatch(cfg, body),
    installId,
    newKey: () => randomUUID(),
    now: () => Date.now(),
    random: () => Math.random(),
    emit: (name, props) => analytics.emit(name, props),
  };
}

const listeners = new Set<() => void>();

/** Fires after anything was queued or a sync ran: the pending count may have moved. */
export function onOutboxChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function changed(): void {
  for (const l of listeners) l();
}

/** Queues a mutation made offline. The caller passes the learner's offset at that moment. */
export async function queueOffline<Op extends QueueableOperation>(
  operation: Op,
  payload: QueuedPayload<Op>,
  tzOffsetMinutes: number,
): Promise<OutboxRow> {
  const row = await enqueue(deps(), operation, payload, tzOffsetMinutes);
  changed();
  return row;
}

/** Sends everything that is due. Concurrent callers share one run. */
export const syncOutbox = singleFlight(async () => {
  try {
    return await drain(deps());
  } finally {
    changed();
  }
});

/**
 * Entries still to reach the server. Quarantined ones are not counted: they will not
 * sync on their own, and a dot that never leaves would read as a stuck app.
 */
export function pendingOutboxCount(): Promise<number> {
  return sqliteOutboxStore(offlineDb).pendingCount();
}

/**
 * Entries still waiting to be sent, oldest first — what the device's offline mirror
 * reads (the path after an offline lesson). Quarantined ones are left out: the server
 * refused them, so nothing they did will happen.
 */
export async function pendingOutboxRows(): Promise<OutboxRow[]> {
  const store = sqliteOutboxStore(offlineDb);
  return store.pending(await store.pendingCount());
}

/**
 * Every entry not yet applied — pending and quarantined — as the Notebook's catch-up
 * reads them, so a note with an unsent or refused write is never overwritten (P127).
 */
export async function unappliedOutboxRows(): Promise<OutboxRow[]> {
  const store = sqliteOutboxStore(offlineDb);
  const pending = await store.pending(await store.pendingCount());
  return [...pending, ...(await store.quarantined())];
}
