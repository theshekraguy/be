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

/** Queues a mutation made offline. The caller passes the learner's offset at that moment. */
export function queueOffline<Op extends QueueableOperation>(
  operation: Op,
  payload: QueuedPayload<Op>,
  tzOffsetMinutes: number,
): Promise<OutboxRow> {
  return enqueue(deps(), operation, payload, tzOffsetMinutes);
}

/** Sends everything that is due. Concurrent callers share one run. */
export const syncOutbox = singleFlight(() => drain(deps()));
