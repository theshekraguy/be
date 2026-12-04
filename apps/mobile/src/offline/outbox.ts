/**
 * The device half of offline sync — `05 §8.2`, I2, AQ31. A mutation made with the
 * radio off becomes an outbox row; `flush` sends the oldest rows to
 * `POST /v1/sync/batch` and applies the server's per-entry verdicts.
 *
 * The rules that matter:
 * - **A row's key is minted once, at enqueue, and never again.** It is the
 *   idempotency key the server replays under, so a resend after a lost response
 *   earns nothing twice.
 * - **Nothing a learner did is silently dropped.** A row leaves the table only when
 *   the server says `applied`, `replayed` or `superseded`. A `rejected` row stays,
 *   quarantined with the server's code.
 * - **Order is `(clientTs, key)`**, the same total order the server sorts by.
 * - **A transient failure retries the whole tail later**, with exponential backoff
 *   and jitter. The server stops a batch at its first transient failure, so an entry
 *   with no verdict was not attempted and stays pending.
 *
 * Everything outside is injected (`OutboxDeps`), so this runs in Vitest with no
 * SQLite, no network and no Expo.
 */
import { C } from '@boro/learning-engine';
import {
  OutboxEntry,
  SyncQuestClaimPayload,
  SyncReviewGradePayload,
  SyncSessionAnswerPayload,
  SyncSessionCompletePayload,
  SyncNoteDeletePayload,
  SyncNoteFolderDeletePayload,
  SyncNoteFolderUpsertPayload,
  SyncNoteUpsertPayload,
  SyncSessionCreatePayload,
  SyncWordCapturePayload,
  type SyncBatchRequest,
  type SyncBatchResponse,
} from '@boro/schemas';
import type { Emitter } from '@boro/analytics';
import type { z } from 'zod';
import { ApiError } from '../api/errors';
import type { OutboxRow, OutboxStore } from './outboxStore';

/** The operations this app queues (`05 §16` AQ31), each with its payload schema. */
const PAYLOADS = {
  'session.create': SyncSessionCreatePayload,
  'session.answer': SyncSessionAnswerPayload,
  'session.complete': SyncSessionCompletePayload,
  'review.grade': SyncReviewGradePayload,
  'quest.claim': SyncQuestClaimPayload,
  // T-046: a My Words capture made offline (`05 §8.1`).
  'word.capture': SyncWordCapturePayload,
  // T-047b: every Notebook write goes through the outbox, online or not (P127).
  'note.upsert': SyncNoteUpsertPayload,
  'note.delete': SyncNoteDeletePayload,
  'note_folder.upsert': SyncNoteFolderUpsertPayload,
  'note_folder.delete': SyncNoteFolderDeletePayload,
} as const satisfies Record<string, z.ZodType>;

export type QueueableOperation = keyof typeof PAYLOADS;
export type QueuedPayload<Op extends QueueableOperation> = z.input<(typeof PAYLOADS)[Op]>;

export interface OutboxDeps {
  readonly store: OutboxStore;
  readonly send: (body: SyncBatchRequest) => Promise<SyncBatchResponse>;
  readonly installId: () => Promise<string>;
  /** A fresh idempotency key: a UUID. */
  readonly newKey: () => string;
  /** Epoch milliseconds. */
  readonly now: () => number;
  /** In `[0, 1)`; the backoff's jitter. */
  readonly random: () => number;
  readonly emit: Emitter['emit'];
}

export type FlushResult =
  /** Nothing pending. */
  | { readonly kind: 'empty' }
  /** The head of the queue is backing off until `retryAt`. */
  | { readonly kind: 'waiting'; readonly retryAt: number }
  /** A batch reached the server. `remaining` rows are still pending. */
  | {
      readonly kind: 'sent';
      readonly response: SyncBatchResponse;
      readonly done: number;
      readonly quarantined: number;
      readonly remaining: number;
    }
  /** The batch did not get a verdict; every row in it backs off until `retryAt`. */
  | { readonly kind: 'failed'; readonly code: string; readonly retryAt: number };

/**
 * Queues one mutation. The payload is validated here, not at send time: a row the
 * server could never accept would otherwise poison every batch it rides in.
 */
export async function enqueue<Op extends QueueableOperation>(
  deps: OutboxDeps,
  operation: Op,
  payload: QueuedPayload<Op>,
  tzOffsetMinutes: number,
): Promise<OutboxRow> {
  const parsed = PAYLOADS[operation].safeParse(payload);
  if (!parsed.success) throw new ApiError('VALIDATION_FAILED', 0);
  const at = deps.now();
  const entry = OutboxEntry.safeParse({
    key: deps.newKey(),
    operation,
    clientTs: new Date(at).toISOString(),
    tzOffsetMinutes,
    deviceInstallId: await deps.installId(),
    payload,
  });
  if (!entry.success) throw new ApiError('VALIDATION_FAILED', 0);

  const row: OutboxRow = {
    key: entry.data.key,
    operation,
    clientTs: entry.data.clientTs,
    clientTsMs: at,
    tzOffsetMinutes: entry.data.tzOffsetMinutes,
    deviceInstallId: entry.data.deviceInstallId,
    payload: JSON.stringify(payload),
    attempts: 0,
    nextAttemptAt: 0,
    quarantinedCode: null,
    createdAt: at,
  };
  await deps.store.add(row);
  return row;
}

/** `05 §8.2`: 1 s, 2 s, 4 s … capped at 5 min, then "equal jitter" (half fixed, half random). */
export function backoffMs(attempts: number, random: number): number {
  const exp = Math.min(C.sync.backoffMaxMs, C.sync.backoffBaseMs * 2 ** Math.max(0, attempts - 1));
  return Math.round(exp / 2 + (exp / 2) * random);
}

const DONE = new Set(['applied', 'replayed', 'superseded']);

/** Sends the oldest pending batch once. Callers keep one flush in flight at a time. */
export async function flush(deps: OutboxDeps): Promise<FlushResult> {
  const rows = await deps.store.pending(C.sync.batchSize);
  const head = rows[0];
  if (head === undefined) return { kind: 'empty' };
  const now = deps.now();
  if (head.nextAttemptAt > now) return { kind: 'waiting', retryAt: head.nextAttemptAt };

  deps.emit('sync.batch_sent', {
    entryCount: rows.length,
    offlineMs: Math.max(0, now - head.clientTsMs),
  });

  let response: SyncBatchResponse;
  try {
    response = await deps.send({ entries: rows.map(toEntry) });
  } catch (err: unknown) {
    const code = err instanceof ApiError ? err.code : 'INTERNAL';
    const retryAt = await backOff(deps, rows, now);
    return { kind: 'failed', code, retryAt };
  }

  const byKey = new Map(response.results.map((r) => [r.key, r]));
  const done: string[] = [];
  const rejected = new Map<string, number>();
  const unanswered: OutboxRow[] = [];
  for (const row of rows) {
    const verdict = byKey.get(row.key);
    if (verdict === undefined) {
      unanswered.push(row);
    } else if (DONE.has(verdict.status)) {
      done.push(row.key);
    } else {
      // `rejected`: the server's code is the reason; keep the row so nothing is lost.
      const code = verdict.code ?? 'INTERNAL';
      await deps.store.quarantine(row.key, code);
      rejected.set(code, (rejected.get(code) ?? 0) + 1);
    }
  }
  await deps.store.remove(done);
  for (const [code, entryCount] of rejected) deps.emit('sync.batch_rejected', { entryCount, code });
  // The server stopped at a transient failure: what it never reached waits, the rest
  // of the queue behind it too (they are later in the same total order).
  if (unanswered.length > 0) await backOff(deps, unanswered, now);

  return {
    kind: 'sent',
    response,
    done: done.length,
    quarantined: [...rejected.values()].reduce((a, b) => a + b, 0),
    remaining: await deps.store.pendingCount(),
  };
}

/**
 * Drains the queue: flushes until it is empty, waiting, or a batch fails. Returns the
 * last batch's outcome and the latest authoritative totals seen, if any.
 */
export async function drain(
  deps: OutboxDeps,
): Promise<{ readonly last: FlushResult; readonly response: SyncBatchResponse | null }> {
  let response: SyncBatchResponse | null = null;
  for (;;) {
    const last = await flush(deps);
    if (last.kind !== 'sent') return { last, response };
    response = last.response;
    // Stop when a batch made no progress, so a server that answers nothing useful
    // cannot spin this loop.
    if (last.remaining === 0 || last.done + last.quarantined === 0) return { last, response };
  }
}

/**
 * Keeps at most one drain in flight: the sync loop fires on connectivity, on
 * foreground and on a timer, and two concurrent sends of the same rows would race
 * their verdicts.
 */
export function singleFlight<T>(run: () => Promise<T>): () => Promise<T> {
  let inFlight: Promise<T> | null = null;
  return async () => {
    if (inFlight !== null) return inFlight;
    inFlight = run();
    try {
      return await inFlight;
    } finally {
      inFlight = null;
    }
  };
}

async function backOff(deps: OutboxDeps, rows: readonly OutboxRow[], now: number): Promise<number> {
  const attempts = (rows[0]?.attempts ?? 0) + 1;
  const retryAt = now + backoffMs(attempts, deps.random());
  await deps.store.deferred(
    rows.map((r) => r.key),
    attempts,
    retryAt,
  );
  return retryAt;
}

function toEntry(row: OutboxRow): OutboxEntry {
  return {
    key: row.key,
    operation: row.operation,
    clientTs: row.clientTs,
    tzOffsetMinutes: row.tzOffsetMinutes,
    deviceInstallId: row.deviceInstallId,
    payload: JSON.parse(row.payload) as unknown,
  };
}
