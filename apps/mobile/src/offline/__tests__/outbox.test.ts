import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { C } from '@boro/learning-engine';
import { EMPTY_NOTE_DOC, type SyncBatchRequest, type SyncBatchResponse } from '@boro/schemas';
import { ApiError } from '../../api/errors';
import { backoffMs, drain, enqueue, flush, singleFlight, type OutboxDeps } from '../outbox';
import { memoryOutboxStore, type OutboxStore } from '../outboxStore';

const INSTALL = '01932000-0000-7000-8000-0000000000e1';
const T0 = Date.parse('2026-12-04T06:00:00Z');

const AUTHORITATIVE = { xpTotal: 10, pearls: 0, streakLength: 1, activeTreeGp: 8 };

type Verdict = SyncBatchResponse['results'][number];
type Server = (body: SyncBatchRequest) => Promise<SyncBatchResponse>;

function respond(results: Verdict[]): SyncBatchResponse {
  return { results, authoritative: AUTHORITATIVE, serverTime: new Date(T0).toISOString() };
}

const allApplied: Server = async (body) =>
  respond(body.entries.map((e) => ({ key: e.key, status: 'applied' })));

function harness(send: Server, store: OutboxStore = memoryOutboxStore()) {
  let clock = T0;
  let n = 0;
  const events: { name: string; props: unknown }[] = [];
  const deps: OutboxDeps = {
    store,
    send,
    installId: async () => INSTALL,
    newKey: () => `01932000-0000-7000-8000-${(n++).toString(16).padStart(12, '0')}`,
    now: () => clock,
    random: () => 0.5,
    emit: ((name: string, props: unknown) => {
      events.push({ name, props });
    }) as OutboxDeps['emit'],
  };
  return {
    deps,
    store,
    events,
    tick: (ms: number) => {
      clock += ms;
    },
    at: () => clock,
  };
}

const claim = (h: ReturnType<typeof harness>) =>
  enqueue(
    h.deps,
    'quest.claim',
    { body: { clientTs: new Date(h.at()).toISOString(), tzOffsetMinutes: 360 } },
    360,
  );

describe('enqueue', () => {
  it('stores a validated entry with a fresh key, the install id and the client time', async () => {
    const h = harness(allApplied);
    const row = await claim(h);
    expect(row).toMatchObject({
      operation: 'quest.claim',
      clientTs: '2026-12-04T06:00:00.000Z',
      clientTsMs: T0,
      tzOffsetMinutes: 360,
      deviceInstallId: INSTALL,
      attempts: 0,
      quarantinedCode: null,
    });
    expect(await h.store.pending(10)).toEqual([row]);
  });

  it('refuses a payload the server could never accept, and stores nothing', async () => {
    const h = harness(allApplied);
    await expect(
      enqueue(h.deps, 'session.answer', { sessionId: 'nope' } as never, 360),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(
      enqueue(h.deps, 'quest.claim', { body: { clientTs: 'x', tzOffsetMinutes: 0 } } as never, 0),
    ).rejects.toBeInstanceOf(ApiError);
    expect(await h.store.pendingCount()).toBe(0);
  });

  it('refuses an operation it does not know', async () => {
    const h = harness(allApplied);
    await expect(enqueue(h.deps, 'note.archive' as never, {} as never, 0)).rejects.toThrow();
  });

  it('queues a Notebook write only in the NoteDoc format (T-047b, DBQ14)', async () => {
    const h = harness(allApplied);
    const noteId = '01932000-0000-7000-8000-0000000000a1';
    const body = {
      clientUpdatedAt: '2026-12-05T09:00:00.000Z',
      baseUpdatedAt: null,
      bodyRich: EMPTY_NOTE_DOC,
      bodyPlain: '',
    };
    await enqueue(h.deps, 'note.upsert', { noteId, body }, 360);
    await expect(
      enqueue(h.deps, 'note.upsert', { noteId, body: { ...body, bodyRich: {} as never } }, 360),
    ).rejects.toBeInstanceOf(ApiError);
    expect(await h.store.pendingCount()).toBe(1);
  });
});

describe('flush', () => {
  it('is empty with nothing queued, and sends nothing', async () => {
    let calls = 0;
    const h = harness(async (b) => {
      calls++;
      return allApplied(b);
    });
    expect(await flush(h.deps)).toEqual({ kind: 'empty' });
    expect(calls).toBe(0);
  });

  it('sends in (clientTs, key) order and removes what the server applied or replayed', async () => {
    const sent: string[] = [];
    const h = harness(async (b) => {
      sent.push(...b.entries.map((e) => e.key));
      return respond(
        b.entries.map((e, i) => ({ key: e.key, status: i === 0 ? 'replayed' : 'applied' })),
      );
    });
    const late = await claim(h);
    h.tick(-60_000); // the clock went back: this one is older, so it goes first
    const early = await claim(h);
    const result = await flush(h.deps);
    expect(sent).toEqual([early.key, late.key]);
    expect(result).toMatchObject({ kind: 'sent', done: 2, quarantined: 0, remaining: 0 });
    expect(h.events[0]).toEqual({
      name: 'sync.batch_sent',
      props: { entryCount: 2, offlineMs: 0 },
    });
  });

  it('keeps a rejected entry, quarantined with its code, and goes on past it', async () => {
    const h = harness(async (b) =>
      respond([
        { key: b.entries[0]!.key, status: 'rejected', code: 'OUT_OF_HEARTS' },
        { key: b.entries[1]!.key, status: 'applied' },
      ]),
    );
    const bad = await claim(h);
    h.tick(1);
    await claim(h);
    const result = await flush(h.deps);
    expect(result).toMatchObject({ kind: 'sent', done: 1, quarantined: 1, remaining: 0 });
    expect(await h.store.quarantined()).toEqual([{ ...bad, quarantinedCode: 'OUT_OF_HEARTS' }]);
    expect(h.events).toContainEqual({
      name: 'sync.batch_rejected',
      props: { entryCount: 1, code: 'OUT_OF_HEARTS' },
    });
    // A quarantined entry is never sent again.
    expect(await flush(h.deps)).toEqual({ kind: 'empty' });
  });

  it('backs off the whole batch when it gets no verdict, then retries it with the same keys', async () => {
    const keys: string[][] = [];
    let fail = true;
    const h = harness(async (b) => {
      keys.push(b.entries.map((e) => e.key));
      if (fail) throw new ApiError('NETWORK', 0);
      return allApplied(b);
    });
    await claim(h);
    h.tick(1);
    await claim(h);

    const failed = await flush(h.deps);
    expect(failed).toEqual({ kind: 'failed', code: 'NETWORK', retryAt: h.at() + 750 });
    expect(await flush(h.deps)).toEqual({ kind: 'waiting', retryAt: h.at() + 750 });

    h.tick(750);
    fail = false;
    expect(await flush(h.deps)).toMatchObject({ kind: 'sent', done: 2, remaining: 0 });
    expect(keys[1]).toEqual(keys[0]);
  });

  it('when the server stops at a transient failure, keeps what it never reached', async () => {
    const h = harness(async (b) => respond([{ key: b.entries[0]!.key, status: 'applied' }]));
    await claim(h);
    h.tick(1);
    const second = await claim(h);
    const result = await flush(h.deps);
    expect(result).toMatchObject({ kind: 'sent', done: 1, remaining: 1 });
    const [left] = await h.store.pending(10);
    expect(left).toMatchObject({ key: second.key, attempts: 1 });
    expect(left!.nextAttemptAt).toBeGreaterThan(h.at());
  });

  it('sends at most one batch of C.sync.batchSize', async () => {
    const sizes: number[] = [];
    const h = harness(async (b) => {
      sizes.push(b.entries.length);
      return allApplied(b);
    });
    for (let i = 0; i < C.sync.batchSize + 3; i++) {
      await claim(h);
      h.tick(1);
    }
    const { last } = await drain(h.deps);
    expect(sizes).toEqual([C.sync.batchSize, 3]);
    expect(last).toMatchObject({ kind: 'sent', remaining: 0 });
  });
});

describe('drain', () => {
  it('stops rather than spin when a batch makes no progress', async () => {
    let calls = 0;
    const h = harness(async () => {
      calls++;
      return respond([]);
    });
    await claim(h);
    const { last, response } = await drain(h.deps);
    expect(calls).toBe(1);
    expect(last).toMatchObject({ kind: 'sent', done: 0, remaining: 1 });
    expect(response?.authoritative).toEqual(AUTHORITATIVE);
  });

  it('returns the failure and no response when nothing reached the server', async () => {
    const h = harness(async () => {
      throw new Error('boom');
    });
    await claim(h);
    const { last, response } = await drain(h.deps);
    expect(last).toMatchObject({ kind: 'failed', code: 'INTERNAL' });
    expect(response).toBeNull();
  });
});

describe('backoffMs', () => {
  it('doubles from 1 s and caps at 5 min, with half of it jittered', () => {
    expect(backoffMs(1, 0)).toBe(500);
    expect(backoffMs(1, 1)).toBe(1_000);
    expect(backoffMs(3, 1)).toBe(4_000);
    expect(backoffMs(30, 1)).toBe(C.sync.backoffMaxMs);
    expect(backoffMs(30, 0)).toBe(C.sync.backoffMaxMs / 2);
  });
});

describe('singleFlight', () => {
  it('shares one run between concurrent callers, and starts a new one after', async () => {
    let runs = 0;
    let release: () => void = () => undefined;
    const run = singleFlight(async () => {
      runs++;
      await new Promise<void>((r) => {
        release = r;
      });
      return runs;
    });
    const a = run();
    const b = run();
    release();
    expect(await Promise.all([a, b])).toEqual([1, 1]);
    const c = run();
    release();
    expect(await c).toBe(2);
  });
});

/**
 * The property `05 §8.2` exists for: however the network fails — before the server
 * sees a batch, after it applied the batch but before the answer arrived, or part
 * way through — every entry is applied by the server exactly once, in client order,
 * and leaves the device only once it has been.
 */
describe('property: no loss, no double award', () => {
  type Fault = 'ok' | 'drop_request' | 'drop_response' | 'stop_after_one';

  it('converges to every entry applied once, whatever fails', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 12 }),
        fc.array(fc.constantFrom<Fault>('ok', 'drop_request', 'drop_response', 'stop_after_one'), {
          minLength: 1,
          maxLength: 30,
        }),
        fc.array(fc.integer({ min: -5_000, max: 60_000 }), { minLength: 12, maxLength: 12 }),
        async (count, faults, gaps) => {
          // One clean call per cycle, so the network does eventually work.
          const cycle: Fault[] = [...faults, 'ok'];
          const applied = new Map<string, number>();
          const order: string[] = [];
          let call = 0;
          const h = harness(async (b) => {
            const fault = cycle[call++ % cycle.length] ?? 'ok';
            if (fault === 'drop_request') throw new ApiError('NETWORK', 0);
            const results: Verdict[] = [];
            for (const e of b.entries) {
              const seen = applied.has(e.key);
              applied.set(e.key, (applied.get(e.key) ?? 0) + (seen ? 0 : 1));
              if (!seen) order.push(`${e.clientTs}|${e.key}`);
              results.push({ key: e.key, status: seen ? 'replayed' : 'applied' });
              if (fault === 'stop_after_one') break;
            }
            if (fault === 'drop_response') throw new ApiError('TIMEOUT', 0);
            return respond(results);
          });

          const keys: string[] = [];
          for (let i = 0; i < count; i++) {
            keys.push((await claim(h)).key);
            h.tick(gaps[i] ?? 0);
          }

          for (let round = 0; round < 200 && (await h.store.pendingCount()) > 0; round++) {
            const r = await flush(h.deps);
            if (r.kind === 'waiting' || r.kind === 'failed') h.tick(C.sync.backoffMaxMs);
          }

          expect(await h.store.pendingCount()).toBe(0);
          expect(await h.store.quarantined()).toEqual([]);
          expect([...applied.keys()].sort()).toEqual([...keys].sort());
          expect([...applied.values()].every((n) => n === 1)).toBe(true);
          // First applications happen in (clientTs, key) order.
          expect(order).toEqual([...order].sort());
        },
      ),
      { numRuns: 200 },
    );
  });
});
