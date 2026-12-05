import { describe, expect, it, vi } from 'vitest';
import { WORKERS_AI_MAX_COMPLETION_TOKENS } from '../constants.js';
import { EnrichStop } from '../enrich.js';
import {
  WORKERS_AI_MODEL,
  WORKERS_AI_PROVIDER,
  WorkersAiError,
  createWorkersAiComplete,
  workersAiConfigFromEnv,
  type FetchInitLike,
  type FetchLike,
  type FetchResponseLike,
} from '../workersAi.js';

const TOKEN = 'cf-secret-TOKEN-7f3a9c';
const CONFIG = { accountId: 'acc123', apiToken: TOKEN };
const OPTS = { temperature: 0.4 };

type Scripted = FetchResponseLike | Error;

function res(status: number, body: unknown, retryAfter?: string): FetchResponseLike {
  return {
    status,
    headers: { get: (n: string) => (n === 'retry-after' ? (retryAfter ?? null) : null) },
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

const ok = (content: string | null = '{"a":1}') =>
  res(200, {
    success: true,
    errors: [],
    result: {
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 812, completion_tokens: 640, total_tokens: 1452 },
    },
  });
const cfError = (status: number, code: number, message: string) =>
  res(status, { success: false, errors: [{ code, message }], result: null });

/** A scripted fetch: answers in order, records every call. No network, ever. */
function scripted(answers: Scripted[]) {
  const calls: { url: string; init: FetchInitLike }[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const next = answers.shift();
    if (next === undefined) throw new Error('script exhausted');
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetchImpl, calls };
}

function setup(answers: Scripted[], extra: { breakerThreshold?: number } = {}) {
  const s = scripted(answers);
  const sleep = vi.fn(async (_ms: number) => undefined);
  const logs: string[] = [];
  const complete = createWorkersAiComplete(CONFIG, {
    fetchImpl: s.fetchImpl,
    sleep,
    log: (m) => logs.push(m),
    ...extra,
  });
  return { ...s, sleep, logs, complete };
}

describe('workersAiConfigFromEnv', () => {
  it('reads both variables, trimmed', () => {
    expect(
      workersAiConfigFromEnv({ CLOUDFLARE_ACCOUNT_ID: ' acc ', CLOUDFLARE_API_TOKEN: 'tok\n' }),
    ).toEqual({ accountId: 'acc', apiToken: 'tok' });
  });

  it('names what is missing, never a value', () => {
    expect(() => workersAiConfigFromEnv({ CLOUDFLARE_API_TOKEN: TOKEN })).toThrow(
      /^missing CLOUDFLARE_ACCOUNT_ID \(/,
    );
    try {
      workersAiConfigFromEnv({ CLOUDFLARE_API_TOKEN: TOKEN });
    } catch (err) {
      expect(String(err)).not.toContain(TOKEN);
    }
    expect(() => workersAiConfigFromEnv({})).toThrow(
      'missing CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN',
    );
  });
});

describe('createWorkersAiComplete', () => {
  it('posts the prompt to the account and model, and maps the answer with provenance', async () => {
    const { complete, calls } = setup([ok('{"senses":[]}')]);
    const c = await complete('WORD: price', OPTS);
    expect(c).toEqual({
      text: '{"senses":[]}',
      model: WORKERS_AI_MODEL,
      provider: WORKERS_AI_PROVIDER,
      inputTokens: 812,
      outputTokens: 640,
    });
    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call?.url).toBe(
      'https://api.cloudflare.com/client/v4/accounts/acc123/ai/run/@cf/google/gemma-4-26b-a4b-it',
    );
    expect(call?.init.method).toBe('POST');
    expect(call?.init.headers['Authorization']).toBe(`Bearer ${TOKEN}`);
    expect(call?.init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(call?.init.body ?? '')).toEqual({
      messages: [{ role: 'user', content: 'WORD: price' }],
      temperature: 0.4,
      max_completion_tokens: WORKERS_AI_MAX_COMPLETION_TOKENS,
      response_format: { type: 'json_object' },
      chat_template_kwargs: { enable_thinking: false },
    });
  });

  it('can turn JSON mode off and thinking on', async () => {
    const s = scripted([ok()]);
    const complete = createWorkersAiComplete(
      { ...CONFIG, jsonMode: false, thinking: true },
      { fetchImpl: s.fetchImpl },
    );
    await complete('p', OPTS);
    const body = JSON.parse(s.calls[0]?.init.body ?? '') as Record<string, unknown>;
    expect(body).not.toHaveProperty('response_format');
    expect(body['chat_template_kwargs']).toEqual({ enable_thinking: true });
  });

  it('reads the older `result.response` shape too, with no usage as zero tokens', async () => {
    const { complete } = setup([res(200, { success: true, result: { response: '{"x":1}' } })]);
    expect(await complete('p', OPTS)).toMatchObject({ text: '{"x":1}', inputTokens: 0 });
  });

  it('retries 429-capacity, 5xx, 408 and network faults with exponential backoff', async () => {
    const { complete, calls, sleep } = setup([
      cfError(429, 3040, 'Capacity temporarily exceeded, please try again.'),
      res(503, 'bad gateway'),
      new TypeError('fetch failed'),
      ok('{"done":true}'),
    ]);
    expect((await complete('p', OPTS)).text).toBe('{"done":true}');
    expect(calls).toHaveLength(4);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([2000, 4000, 8000]);
  });

  it('honours Retry-After, capped', async () => {
    const { complete, sleep } = setup([res(429, {}, '7'), res(500, {}, '999'), ok()]);
    await complete('p', OPTS);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([7000, 60_000]);
  });

  it('gives up after four tries with a WorkersAiError', async () => {
    const { complete, calls } = setup([res(500, {}), res(500, {}), res(502, {}), res(504, {})]);
    await expect(complete('p', OPTS)).rejects.toBeInstanceOf(WorkersAiError);
    expect(calls).toHaveLength(4);
  });

  it('does not retry a 400 or an answer with no content', async () => {
    const bad = setup([cfError(400, 3003, 'Incomplete request')]);
    await expect(bad.complete('p', OPTS)).rejects.toThrow('HTTP 400 3003 Incomplete request');
    expect(bad.calls).toHaveLength(1);
    const empty = setup([ok(null)]);
    await expect(empty.complete('p', OPTS)).rejects.toThrow('empty answer');
    const odd = setup([res(200, { success: true, result: { choices: 'nope' } })]);
    await expect(odd.complete('p', OPTS)).rejects.toThrow('unexpected result shape');
    const html = setup([res(200, '<html>')]);
    await expect(html.complete('p', OPTS)).rejects.toThrow('HTTP 200');
  });

  it('stops the run (no retry) when the free daily allocation is spent', async () => {
    const { complete, calls } = setup([
      cfError(429, 3036, 'You have used up your daily free allocation of 10,000 neurons.'),
    ]);
    const err = await complete('p', OPTS).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EnrichStop);
    expect(err).toMatchObject({ reason: 'daily-limit' });
    expect(calls).toHaveLength(1);
  });

  it('stops on 401/403 and opens the breaker, so nothing else is sent', async () => {
    const { complete, calls } = setup([cfError(403, 5035, 'Model requires Workers Paid plan')]);
    await expect(complete('p', OPTS)).rejects.toMatchObject({ reason: 'vendor-refused' });
    await expect(complete('p', OPTS)).rejects.toMatchObject({ reason: 'circuit-open' });
    expect(calls).toHaveLength(1);
  });

  it('opens the breaker after consecutive failed calls; a success resets the count', async () => {
    const { complete, calls, logs } = setup(
      [cfError(400, 1, 'a'), ok(), cfError(400, 1, 'b'), cfError(400, 1, 'c'), ok()],
      { breakerThreshold: 2 },
    );
    await expect(complete('p', OPTS)).rejects.toBeInstanceOf(WorkersAiError);
    await complete('p', OPTS); // resets
    await expect(complete('p', OPTS)).rejects.toBeInstanceOf(WorkersAiError);
    await expect(complete('p', OPTS)).rejects.toBeInstanceOf(WorkersAiError);
    await expect(complete('p', OPTS)).rejects.toMatchObject({ reason: 'circuit-open' });
    expect(calls).toHaveLength(4);
    expect(logs).toContain('workers-ai: breaker open after 2 failed calls in a row');
  });

  it('never puts the token in a log line, an error or a stop', async () => {
    // A hostile body that echoes the token: it must still be redacted.
    const echo = (status: number, code: number) =>
      cfError(status, code, `bad Authorization: Bearer ${TOKEN}`);
    const { complete, logs } = setup(
      [echo(500, 1), echo(400, 2), echo(429, 3036), echo(401, 10000)],
      { breakerThreshold: 99 },
    );
    const seen: unknown[] = [];
    for (let i = 0; i < 3; i += 1) seen.push(await complete('p', OPTS).catch((e: unknown) => e));
    const text = [...logs, ...seen.map((e) => (e instanceof Error ? `${e.name} ${e.message}` : ''))]
      .concat(seen.map((e) => JSON.stringify(e)))
      .join('\n');
    expect(text).toContain('[redacted]');
    expect(text).not.toContain(TOKEN);
  });

  it('times each request out through its AbortSignal', async () => {
    const fetchImpl: FetchLike = async (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(init.signal.reason as Error));
      });
    const complete = createWorkersAiComplete(CONFIG, { fetchImpl, timeoutMs: 20, maxAttempts: 1 });
    const err = await complete('p', OPTS).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(WorkersAiError);
    expect(String(err)).toMatch(/network (TimeoutError|AbortError) after 1 tries/);
  });
});
