import { describe, expect, it } from 'vitest';
import {
  EXPO_MAX_BATCH,
  EXPO_PUSH_URL,
  createExpoPushSender,
  type ExpoPushConfig,
  type FetchLike,
  type HttpResponseLike,
  type PushMessage,
} from '../expo.js';
import { createFakePushSender } from '../fake.js';

/** The Expo adapter against a scripted `fetch` — no network (`05 §13`, T-055a). */

const msg = (to: string): PushMessage => ({
  to,
  title: 't',
  body: 'b',
  data: { url: '/', analyticsId: 'a', templateKey: 'practice' },
});

const json = (status: number, body: unknown): HttpResponseLike => ({
  status,
  json: async () => body,
});

interface Call {
  readonly url: string;
  readonly headers: Record<string, string>;
  readonly body: unknown;
}

/** A fetch that answers from a script, one entry per call; an Error entry throws. */
function scripted(script: (HttpResponseLike | Error | ((count: number) => HttpResponseLike))[]): {
  fetch: FetchLike;
  calls: Call[];
} {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    const body = JSON.parse(init.body) as unknown[];
    calls.push({ url, headers: init.headers, body });
    const next = script.shift();
    if (next === undefined) throw new Error('unscripted call');
    if (next instanceof Error) throw next;
    return typeof next === 'function' ? next(body.length) : next;
  };
  return { fetch, calls };
}

const okFor = (count: number): HttpResponseLike =>
  json(200, { data: Array.from({ length: count }, (_, i) => ({ status: 'ok', id: `r${i}` })) });

function sender(fetch: FetchLike, over: Partial<ExpoPushConfig> = {}) {
  const sleeps: number[] = [];
  let clock = 0;
  const s = createExpoPushSender({
    fetch,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    now: () => clock,
    ...over,
  });
  return {
    s,
    sleeps,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

describe('createExpoPushSender', () => {
  it('posts the messages to Expo as one JSON array and returns a ticket per message', async () => {
    const { fetch, calls } = scripted([okFor]);
    const { s } = sender(fetch);
    const tickets = await s.send([msg('ExponentPushToken[a]'), msg('ExponentPushToken[b]')]);
    expect(tickets).toEqual([
      { kind: 'ok', id: 'r0' },
      { kind: 'ok', id: 'r1' },
    ]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(EXPO_PUSH_URL);
    expect(calls[0]?.headers['content-type']).toBe('application/json');
    expect(calls[0]?.headers['authorization']).toBeUndefined();
    expect(calls[0]?.body).toEqual([msg('ExponentPushToken[a]'), msg('ExponentPushToken[b]')]);
  });

  it('sends the access token only when one is configured', async () => {
    const { fetch, calls } = scripted([okFor]);
    await sender(fetch, { accessToken: 'secret' }).s.send([msg('x')]);
    expect(calls[0]?.headers['authorization']).toBe('Bearer secret');
  });

  it('splits more than 100 messages into batches, in order', async () => {
    const { fetch, calls } = scripted([okFor, okFor, okFor]);
    const tickets = await sender(fetch).s.send(
      Array.from({ length: EXPO_MAX_BATCH * 2 + 1 }, (_, i) => msg(`t${i}`)),
    );
    expect(calls.map((c) => (c.body as unknown[]).length)).toEqual([100, 100, 1]);
    expect(tickets).toHaveLength(201);
  });

  it('sends nothing for no messages', async () => {
    const { fetch, calls } = scripted([]);
    expect(await sender(fetch).s.send([])).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it('maps DeviceNotRegistered to a dead token and other ticket errors to rejected', async () => {
    const { fetch } = scripted([
      json(200, {
        data: [
          { status: 'error', message: 'x', details: { error: 'DeviceNotRegistered' } },
          { status: 'error', message: 'x', details: { error: 'MessageTooBig' } },
          { status: 'error', message: 'x' },
          'garbage',
        ],
      }),
    ]);
    expect(await sender(fetch).s.send([msg('a'), msg('b'), msg('c'), msg('d')])).toEqual([
      { kind: 'dead_token' },
      { kind: 'rejected', code: 'MessageTooBig' },
      { kind: 'rejected', code: 'unknown' },
      { kind: 'rejected', code: 'malformed_ticket' },
    ]);
  });

  it('reads a single ticket object for a single message', async () => {
    const { fetch } = scripted([json(200, { data: { status: 'ok', id: 'only' } })]);
    expect(await sender(fetch).s.send([msg('a')])).toEqual([{ kind: 'ok', id: 'only' }]);
  });

  it('refuses a ticket list of the wrong length rather than guessing which is which', async () => {
    const { fetch } = scripted([json(200, { data: [{ status: 'ok', id: 'x' }] })]);
    expect(await sender(fetch).s.send([msg('a'), msg('b')])).toEqual([
      { kind: 'rejected', code: 'ticket_count_mismatch' },
      { kind: 'rejected', code: 'ticket_count_mismatch' },
    ]);
  });

  it('retries 429, 5xx, network failures and unreadable 200s with doubling backoff', async () => {
    const { fetch, calls } = scripted([json(429, {}), json(503, {}), okFor]);
    const { s, sleeps } = sender(fetch);
    expect(await s.send([msg('a')])).toEqual([{ kind: 'ok', id: 'r0' }]);
    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([2_000, 4_000]);

    const broken: HttpResponseLike = {
      status: 200,
      json: async () => {
        throw new Error('bad json');
      },
    };
    const second = scripted([new Error('ECONNRESET'), broken, okFor]);
    expect(await sender(second.fetch).s.send([msg('a')])).toEqual([{ kind: 'ok', id: 'r0' }]);
    expect(second.calls).toHaveLength(3);
  });

  it('never retries a 400: the payload is wrong and will stay wrong', async () => {
    const { fetch, calls } = scripted([
      json(400, { errors: [{ code: 'PUSH_TOO_MANY_EXPERIENCE_IDS', message: 'x' }] }),
    ]);
    expect(await sender(fetch).s.send([msg('a')])).toEqual([
      { kind: 'rejected', code: 'PUSH_TOO_MANY_EXPERIENCE_IDS' },
    ]);
    expect(calls).toHaveLength(1);

    const plain = scripted([
      json(401, 'nope'),
      {
        status: 403,
        json: async () => {
          throw new Error('no body');
        },
      },
    ]);
    const s = sender(plain.fetch).s;
    expect(await s.send([msg('a')])).toEqual([{ kind: 'rejected', code: 'http_401' }]);
    expect(await s.send([msg('a')])).toEqual([{ kind: 'rejected', code: 'http_403' }]);
  });

  it('gives up as unavailable after the last attempt', async () => {
    const { fetch, calls } = scripted([json(500, {}), json(500, {}), json(500, {})]);
    expect(await sender(fetch).s.send([msg('a'), msg('b')])).toEqual([
      { kind: 'unavailable' },
      { kind: 'unavailable' },
    ]);
    expect(calls).toHaveLength(3);
  });

  it('opens the breaker after repeated failures, then lets one call through after the cooldown', async () => {
    const { fetch, calls } = scripted([new Error('down'), new Error('down'), okFor]);
    const { s, advance } = sender(fetch, {
      maxAttempts: 1,
      breakerThreshold: 2,
      breakerCooldownMs: 1_000,
    });
    expect(await s.send([msg('a')])).toEqual([{ kind: 'unavailable' }]);
    expect(await s.send([msg('a')])).toEqual([{ kind: 'unavailable' }]);
    // Open: fails fast without calling Expo.
    expect(await s.send([msg('a')])).toEqual([{ kind: 'unavailable' }]);
    expect(calls).toHaveLength(2);
    advance(1_000);
    expect(await s.send([msg('a')])).toEqual([{ kind: 'ok', id: 'r0' }]);
    expect(calls).toHaveLength(3);
  });

  it('passes an abort signal, so a hung request times out', async () => {
    let signal: AbortSignal | undefined;
    const fetch: FetchLike = async (_url, init) => {
      signal = init.signal;
      return okFor(1);
    };
    await sender(fetch, { timeoutMs: 1234 }).s.send([msg('a')]);
    expect(signal).toBeInstanceOf(AbortSignal);
  });
});

describe('createFakePushSender', () => {
  it('records what it sent, answers dead tokens, and goes down on demand', async () => {
    const fake = createFakePushSender();
    fake.deadTokens.add('dead');
    expect(await fake.send([msg('live'), msg('dead')])).toEqual([
      { kind: 'ok', id: 'fake-ticket-1' },
      { kind: 'dead_token' },
    ]);
    expect(fake.sent.map((m) => m.to)).toEqual(['live']);
    fake.down = true;
    expect(await fake.send([msg('live')])).toEqual([{ kind: 'unavailable' }]);
  });
});
