/**
 * Push delivery through the Expo push service — a ring-3 vendor adapter (CLAUDE.md §3.3,
 * `05 §12`, `05 §13`, `24 §5` P117).
 *
 * `05` names "FCM (Android/web) + APNs, via `expo-notifications`". The app is Expo, and
 * Expo's push service is the free relay in front of FCM/APNs that `expo-notifications`
 * tokens are issued for: FCM still delivers on Android, and the API holds no FCM key
 * (the FCM credential lives in the Expo project). Nothing else in the codebase talks to
 * Expo; swapping to FCM-direct is a new `PushSender`, not a change to the dispatcher.
 *
 * `05 §13` asks every vendor adapter for a timeout, a retry policy, a circuit breaker
 * and a documented fallback:
 *
 * - **Timeout**: each request is aborted after `timeoutMs`.
 * - **Retry**: a network failure, a timeout, 429 or 5xx is retried with exponential
 *   backoff, up to `maxAttempts` in all (Expo's guidance for 429/5xx). A 4xx other than
 *   429 is never retried — the payload is wrong and will stay wrong.
 * - **Circuit breaker**: after `breakerThreshold` consecutive failed requests, sends
 *   fail fast as `unavailable` for `breakerCooldownMs` instead of each waiting out the
 *   retries against an outage.
 * - **Fallback**: none for the push itself. An `unavailable` message is recorded as
 *   `failed` and not re-sent (a late "practise now" is worse than none); every push has
 *   an in-app surface (Home, Review, the Forest) that shows the same thing.
 *
 * Dead tokens (`05 §13` "dead-token pruning"): a per-message `DeviceNotRegistered`
 * becomes `dead_token`, and the caller marks the device's token invalid.
 * `DeviceNotRegistered` can also arrive later in a push RECEIPT; polling receipts is
 * not built in v0.1 (see `24 §5` P117).
 *
 * This file never logs, and never puts a token in an error message.
 */

/** Expo's documented send endpoint. */
export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

/** Expo accepts at most 100 messages per request. */
export const EXPO_MAX_BATCH = 100;

export interface PushMessage {
  /** The device's Expo push token. */
  readonly to: string;
  readonly title: string;
  readonly body: string;
  /** `05 §12`: the deep link and `analyticsId` ride here. Strings only. */
  readonly data: Readonly<Record<string, string>>;
}

/** One result per message, in the order sent. */
export type PushTicket =
  /** Expo accepted it. `id` is the receipt id — accepted, not yet delivered. */
  | { readonly kind: 'ok'; readonly id: string }
  /** `DeviceNotRegistered`: stop sending to this token. */
  | { readonly kind: 'dead_token' }
  /** Expo refused this message (or the whole request) for a reason retrying will not fix. */
  | { readonly kind: 'rejected'; readonly code: string }
  /** Expo could not be reached, or kept failing, or the breaker is open. */
  | { readonly kind: 'unavailable' };

export interface PushSender {
  send(messages: readonly PushMessage[]): Promise<PushTicket[]>;
}

/** The slice of a `fetch` Response this adapter reads. */
export interface HttpResponseLike {
  readonly status: number;
  json(): Promise<unknown>;
}

/** The slice of `fetch` this adapter calls — injected, so no test reaches the network. */
export type FetchLike = (
  url: string,
  init: {
    readonly method: 'POST';
    readonly headers: Record<string, string>;
    readonly body: string;
    readonly signal: AbortSignal;
  },
) => Promise<HttpResponseLike>;

export interface ExpoPushConfig {
  readonly fetch: FetchLike;
  /** Only when "enhanced push security" is on in the Expo project. Optional. */
  readonly accessToken?: string;
  readonly timeoutMs?: number;
  readonly maxAttempts?: number;
  /** First backoff; doubles each retry. */
  readonly backoffMs?: number;
  readonly breakerThreshold?: number;
  readonly breakerCooldownMs?: number;
  /** Injected for tests; the breaker needs a clock it does not own. */
  readonly now?: () => number;
  /** Injected for tests, so a retry does not really wait. */
  readonly sleep?: (ms: number) => Promise<void>;
}

const DEFAULTS = {
  timeoutMs: 10_000,
  maxAttempts: 3,
  backoffMs: 2_000,
  breakerThreshold: 3,
  breakerCooldownMs: 60_000,
};

const realSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** A request-level outcome: tickets, a non-retryable refusal, or a retryable failure. */
type Attempt =
  | { readonly kind: 'tickets'; readonly tickets: PushTicket[] }
  | { readonly kind: 'refused'; readonly code: string }
  | { readonly kind: 'retry' };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function toTicket(raw: unknown): PushTicket {
  if (!isRecord(raw)) return { kind: 'rejected', code: 'malformed_ticket' };
  if (raw['status'] === 'ok' && typeof raw['id'] === 'string') return { kind: 'ok', id: raw['id'] };
  const details = raw['details'];
  const code = isRecord(details) && typeof details['error'] === 'string' ? details['error'] : null;
  if (code === 'DeviceNotRegistered') return { kind: 'dead_token' };
  return { kind: 'rejected', code: code ?? 'unknown' };
}

/** Reads Expo's answer to one request of `count` messages. */
async function readResponse(res: HttpResponseLike, count: number): Promise<Attempt> {
  if (res.status === 429 || res.status >= 500) return { kind: 'retry' };
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return res.status === 200 ? { kind: 'retry' } : { kind: 'refused', code: `http_${res.status}` };
  }
  if (res.status !== 200) {
    const errors = isRecord(body) ? body['errors'] : undefined;
    const first = Array.isArray(errors) ? errors[0] : undefined;
    const code = isRecord(first) && typeof first['code'] === 'string' ? first['code'] : null;
    return { kind: 'refused', code: code ?? `http_${res.status}` };
  }
  const data = isRecord(body) ? body['data'] : undefined;
  // One message to one recipient may come back as a single ticket, not an array.
  const list = Array.isArray(data) ? data : data === undefined ? [] : [data];
  if (list.length !== count) return { kind: 'refused', code: 'ticket_count_mismatch' };
  return { kind: 'tickets', tickets: list.map(toTicket) };
}

export function createExpoPushSender(cfg: ExpoPushConfig): PushSender {
  const timeoutMs = cfg.timeoutMs ?? DEFAULTS.timeoutMs;
  const maxAttempts = Math.max(1, cfg.maxAttempts ?? DEFAULTS.maxAttempts);
  const backoffMs = cfg.backoffMs ?? DEFAULTS.backoffMs;
  const threshold = cfg.breakerThreshold ?? DEFAULTS.breakerThreshold;
  const cooldownMs = cfg.breakerCooldownMs ?? DEFAULTS.breakerCooldownMs;
  const now = cfg.now ?? Date.now;
  const sleep = cfg.sleep ?? realSleep;

  const headers: Record<string, string> = {
    accept: 'application/json',
    'accept-encoding': 'gzip, deflate',
    'content-type': 'application/json',
    ...(cfg.accessToken !== undefined ? { authorization: `Bearer ${cfg.accessToken}` } : {}),
  };

  let consecutiveFailures = 0;
  let openUntil = 0;

  const sendChunk = async (chunk: readonly PushMessage[]): Promise<PushTicket[]> => {
    const unavailable = (): PushTicket[] => chunk.map(() => ({ kind: 'unavailable' }) as const);
    if (now() < openUntil) return unavailable();

    const body = JSON.stringify(chunk);
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (attempt > 0) await sleep(backoffMs * 2 ** (attempt - 1));
      let outcome: Attempt;
      try {
        const res = await cfg.fetch(EXPO_PUSH_URL, {
          method: 'POST',
          headers,
          body,
          signal: AbortSignal.timeout(timeoutMs),
        });
        outcome = await readResponse(res, chunk.length);
      } catch {
        // A network failure or the timeout's abort. Never rethrown: the error may carry
        // the request, and the request carries tokens.
        outcome = { kind: 'retry' };
      }
      if (outcome.kind === 'tickets') {
        consecutiveFailures = 0;
        return outcome.tickets;
      }
      if (outcome.kind === 'refused') {
        consecutiveFailures = 0;
        const code = outcome.code;
        return chunk.map(() => ({ kind: 'rejected', code }) as const);
      }
    }
    consecutiveFailures += 1;
    if (consecutiveFailures >= threshold) openUntil = now() + cooldownMs;
    return unavailable();
  };

  return {
    async send(messages) {
      const out: PushTicket[] = [];
      for (let i = 0; i < messages.length; i += EXPO_MAX_BATCH) {
        out.push(...(await sendChunk(messages.slice(i, i + EXPO_MAX_BATCH))));
      }
      return out;
    },
  };
}
