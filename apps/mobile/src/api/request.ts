/**
 * The fetch shape of one learner call, split out of `client.ts` so the GET/POST
 * difference can be tested in Node. `client.ts` imports Expo; this file does not.
 *
 * POST is the historical default: JSON body, `content-type`, and an idempotency
 * header when the caller kept one. PATCH is the same shape — settings sends one
 * (`05` AQ26) and usually has no idempotency key, because nothing is awarded.
 * GET adds nothing else — a body on a read would be a different request than the
 * one the server implemented. PUT is POST's shape (My Words names its captures, T-046);
 * DELETE carries no body, so it sends no `content-type` either — the server refuses an
 * empty JSON body.
 */

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface LearnerRequest {
  readonly method?: HttpMethod;
  readonly body?: unknown;
  readonly idempotencyKey?: string;
  readonly accessToken?: string;
}

export interface BuiltRequest {
  readonly method: HttpMethod;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
}

export function buildLearnerRequest(call: LearnerRequest): BuiltRequest {
  const method = call.method ?? 'POST';
  const sendsJson = method === 'POST' || method === 'PATCH' || method === 'PUT';
  const payload = sendsJson ? JSON.stringify(call.body) : undefined;
  return {
    method,
    headers: {
      ...(sendsJson ? { 'content-type': 'application/json' } : {}),
      ...(call.accessToken !== undefined ? { authorization: `Bearer ${call.accessToken}` } : {}),
      ...(call.idempotencyKey !== undefined ? { 'idempotency-key': call.idempotencyKey } : {}),
    },
    ...(payload !== undefined ? { body: payload } : {}),
  };
}

/**
 * `https://host:3000/v1/x?y` → `/v1/x?y`. A string strip rather than `new URL`, whose
 * getters React Native has not always implemented.
 */
export function pathOf(url: string): string {
  const path = url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, '');
  return path.startsWith('/') ? path : `/${path}`;
}
