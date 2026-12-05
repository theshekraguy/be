import { z } from 'zod';
import {
  WORKERS_AI_BACKOFF_BASE_MS,
  WORKERS_AI_BACKOFF_MAX_MS,
  WORKERS_AI_BREAKER_THRESHOLD,
  WORKERS_AI_MAX_ATTEMPTS,
  WORKERS_AI_MAX_COMPLETION_TOKENS,
  WORKERS_AI_TIMEOUT_MS,
} from './constants.js';
import { EnrichStop, ReportableCallError, type CompleteFn, type Completion } from './enrich.js';

/**
 * The `04-enrich-ai` vendor adapter (`21 §13` CSQ6, decided 2026-12-05): Cloudflare
 * Workers AI's free allocation, Google's open Gemma 4. Ring 3 — the only file that knows
 * Cloudflare's URL, auth and response shape (`CLAUDE.md §10`).
 *
 * Policy, every call:
 * - **Timeout** `WORKERS_AI_TIMEOUT_MS` per HTTP request.
 * - **Retry** with exponential backoff (or `Retry-After`) on a network fault, 408, 429
 *   "out of capacity" (3040) and 5xx — up to `WORKERS_AI_MAX_ATTEMPTS` tries.
 * - **Breaker**: `WORKERS_AI_BREAKER_THRESHOLD` failed calls in a row open it; it stays
 *   open for the rest of the run and every later call throws `EnrichStop('circuit-open')`.
 * - **Stop, not fail**, when retrying cannot help: Cloudflare's daily free allocation is
 *   spent (429, code 3036) → `daily-limit`; 401/403 (bad token, account or plan) →
 *   `vendor-refused`, which also opens the breaker.
 * - **Fallback** (documented, `21 §6.1`): there is no second free vendor. A stopped run
 *   has already saved every finished word; the rest wait for the next run, which resumes
 *   by lemma. Nothing is dropped, and nothing reaches a learner without review (I6).
 *
 * The API token is sent only in the `Authorization` header and is redacted from every
 * message this module writes or throws.
 */

export const WORKERS_AI_PROVIDER = 'cloudflare-workers-ai';

/**
 * Verified 2026-12-05 against Cloudflare's model page
 * (developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/) and pricing page; it
 * is not on the pricing page's list of models that need a paid plan.
 */
export const WORKERS_AI_MODEL = '@cf/google/gemma-4-26b-a4b-it';

const API_BASE = 'https://api.cloudflare.com/client/v4/accounts';

/** Cloudflare's codes (developers.cloudflare.com/workers-ai/platform/errors/). */
const CODE_DAILY_LIMIT = 3036;

export interface WorkersAiConfig {
  readonly accountId: string;
  readonly apiToken: string;
  readonly model?: string;
  /**
   * `response_format: { type: 'json_object' }`. The model's input schema lists it; the
   * JSON-mode page does not yet name Gemma 4, so the pilot is what confirms it works.
   */
  readonly jsonMode?: boolean;
  /**
   * Gemma 4's reasoning (`chat_template_kwargs.enable_thinking`, default on at Cloudflare).
   * Off by default here: reasoning tokens are billed as output and would roughly double
   * the Neurons a word costs, pushing the batch well past the free allowance's ~4 days.
   */
  readonly thinking?: boolean;
}

export interface FetchInitLike {
  readonly method: 'POST';
  readonly headers: Record<string, string>;
  readonly body: string;
  readonly signal: AbortSignal;
}

/** Structural, so a test scripts it without a real `Response` or a network. */
export interface FetchResponseLike {
  readonly status: number;
  readonly headers?: { get: (name: string) => string | null };
  readonly text: () => Promise<string>;
}

export type FetchLike = (url: string, init: FetchInitLike) => Promise<FetchResponseLike>;

export interface WorkersAiDeps {
  readonly fetchImpl?: FetchLike;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly log?: (message: string) => void;
  readonly timeoutMs?: number;
  readonly maxAttempts?: number;
  readonly backoffBaseMs?: number;
  readonly breakerThreshold?: number;
}

/** A call that failed after its retries, or could not be retried. Counts toward the breaker. */
export class WorkersAiError extends ReportableCallError {
  override readonly name = 'WorkersAiError';
}

/**
 * The two variables, read from an environment (the entry loads `tools/content/.env`,
 * which is gitignored). The error names a missing variable, never a value.
 */
export function workersAiConfigFromEnv(
  env: Readonly<Record<string, string | undefined>>,
): Pick<WorkersAiConfig, 'accountId' | 'apiToken'> {
  const accountId = env['CLOUDFLARE_ACCOUNT_ID']?.trim() ?? '';
  const apiToken = env['CLOUDFLARE_API_TOKEN']?.trim() ?? '';
  const missing = [
    ...(accountId.length === 0 ? ['CLOUDFLARE_ACCOUNT_ID'] : []),
    ...(apiToken.length === 0 ? ['CLOUDFLARE_API_TOKEN'] : []),
  ];
  if (missing.length > 0) {
    throw new Error(`missing ${missing.join(' and ')} (put it in tools/content/.env)`);
  }
  return { accountId, apiToken };
}

const envelopeSchema = z.object({
  success: z.boolean().optional(),
  errors: z
    .array(z.object({ code: z.number().optional(), message: z.string().optional() }))
    .optional(),
  result: z.unknown().optional(),
});

/** The model's output: OpenAI-style `choices` (Gemma 4's schema), or the older `response`. */
const resultSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullable().optional() }).optional(),
        finish_reason: z.string().nullable().optional(),
      }),
    )
    .optional(),
  response: z.string().nullable().optional(),
  usage: z
    .object({
      prompt_tokens: z.number().int().min(0).optional(),
      completion_tokens: z.number().int().min(0).optional(),
    })
    .optional(),
});

type Attempt =
  | { readonly kind: 'ok'; readonly completion: Completion }
  | { readonly kind: 'retry'; readonly why: string; readonly retryAfterMs: number | null }
  | { readonly kind: 'fail'; readonly why: string }
  | { readonly kind: 'stop'; readonly stop: EnrichStop };

export function createWorkersAiComplete(
  config: WorkersAiConfig,
  deps: WorkersAiDeps = {},
): CompleteFn {
  const model = config.model ?? WORKERS_AI_MODEL;
  const fetchImpl = deps.fetchImpl ?? defaultFetch;
  const sleep = deps.sleep ?? defaultSleep;
  const log = deps.log ?? (() => undefined);
  const timeoutMs = deps.timeoutMs ?? WORKERS_AI_TIMEOUT_MS;
  const maxAttempts = deps.maxAttempts ?? WORKERS_AI_MAX_ATTEMPTS;
  const backoffBaseMs = deps.backoffBaseMs ?? WORKERS_AI_BACKOFF_BASE_MS;
  const breakerThreshold = deps.breakerThreshold ?? WORKERS_AI_BREAKER_THRESHOLD;
  const url = `${API_BASE}/${encodeURIComponent(config.accountId)}/ai/run/${model}`;
  const redact = (text: string): string =>
    config.apiToken.length === 0 ? text : text.split(config.apiToken).join('[redacted]');

  let consecutiveFailures = 0;
  let open = false;

  async function attempt(prompt: string, temperature: number): Promise<Attempt> {
    let response: FetchResponseLike;
    let body: string;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messages: [{ role: 'user', content: prompt }],
          temperature,
          max_completion_tokens: WORKERS_AI_MAX_COMPLETION_TOKENS,
          ...(config.jsonMode === false ? {} : { response_format: { type: 'json_object' } }),
          chat_template_kwargs: { enable_thinking: config.thinking === true },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      body = await response.text();
    } catch (err) {
      // A timeout surfaces as TimeoutError/AbortError; the name is enough and carries no URL.
      const name = err instanceof Error ? err.name : 'unknown';
      return { kind: 'retry', why: `network ${name}`, retryAfterMs: null };
    }

    const envelope = envelopeSchema.safeParse(safeJson(body));
    const errors = envelope.success ? (envelope.data.errors ?? []) : [];
    const codes = errors.map((e) => e.code).filter((c): c is number => c !== undefined);
    const why = redact(
      `HTTP ${response.status}${errors.length > 0 ? ` ${errors.map((e) => `${e.code ?? '?'} ${e.message ?? ''}`.trim()).join('; ')}` : ''}`,
    );

    if (response.status === 429 && codes.includes(CODE_DAILY_LIMIT)) {
      return { kind: 'stop', stop: new EnrichStop('daily-limit', why) };
    }
    if (response.status === 401 || response.status === 403) {
      return { kind: 'stop', stop: new EnrichStop('vendor-refused', why) };
    }
    if (response.status === 408 || response.status === 429 || response.status >= 500) {
      return { kind: 'retry', why, retryAfterMs: retryAfter(response) };
    }
    if (response.status < 200 || response.status >= 300 || !envelope.success) {
      return { kind: 'fail', why };
    }
    const result = resultSchema.safeParse(envelope.data.result);
    if (!result.success) return { kind: 'fail', why: 'unexpected result shape' };
    const text = result.data.choices?.[0]?.message?.content ?? result.data.response ?? null;
    if (text === null || text.length === 0) return { kind: 'fail', why: 'empty answer' };
    return {
      kind: 'ok',
      completion: {
        text,
        model,
        provider: WORKERS_AI_PROVIDER,
        inputTokens: result.data.usage?.prompt_tokens ?? 0,
        outputTokens: result.data.usage?.completion_tokens ?? 0,
      },
    };
  }

  function failed(why: string): WorkersAiError {
    consecutiveFailures += 1;
    if (consecutiveFailures >= breakerThreshold && !open) {
      open = true;
      log(`workers-ai: breaker open after ${consecutiveFailures} failed calls in a row`);
    }
    return new WorkersAiError(why);
  }

  return async (prompt, opts) => {
    for (let n = 1; ; n += 1) {
      if (open) throw new EnrichStop('circuit-open', 'too many failed calls in a row');
      const a = await attempt(prompt, opts.temperature);
      if (a.kind === 'ok') {
        consecutiveFailures = 0;
        return a.completion;
      }
      if (a.kind === 'stop') {
        if (a.stop.reason === 'vendor-refused') open = true;
        throw a.stop;
      }
      if (a.kind === 'fail') throw failed(a.why);
      if (n >= maxAttempts) throw failed(`${a.why} after ${n} tries`);
      const delay = Math.min(
        a.retryAfterMs ?? backoffBaseMs * 2 ** (n - 1),
        WORKERS_AI_BACKOFF_MAX_MS,
      );
      log(`workers-ai: ${a.why}; retry ${n}/${maxAttempts - 1} in ${delay} ms`);
      await sleep(delay);
    }
  };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** `Retry-After` in seconds, if the response sent a sane one. */
function retryAfter(response: FetchResponseLike): number | null {
  const raw = response.headers?.get('retry-after');
  if (raw == null) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;
}

async function defaultFetch(url: string, init: FetchInitLike): Promise<FetchResponseLike> {
  return globalThis.fetch(url, init);
}

async function defaultSleep(ms: number): Promise<void> {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}
