/**
 * The fetch shape of one learner call, split out of `client.ts` so the GET/POST
 * difference can be tested in Node. `client.ts` imports Expo; this file does not.
 *
 * POST is the historical default: JSON body, `content-type`, and an idempotency
 * header when the caller kept one. GET adds nothing else — a body on a read would
 * be a different request than the one the server implemented.
 */

export interface LearnerRequest {
  readonly method?: 'GET' | 'POST';
  readonly body?: unknown;
  readonly idempotencyKey?: string;
  readonly accessToken?: string;
}

export interface BuiltRequest {
  readonly method: 'GET' | 'POST';
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
}

export function buildLearnerRequest(call: LearnerRequest): BuiltRequest {
  const method = call.method ?? 'POST';
  const payload = method === 'POST' ? JSON.stringify(call.body) : undefined;
  return {
    method,
    headers: {
      ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
      ...(call.accessToken !== undefined ? { authorization: `Bearer ${call.accessToken}` } : {}),
      ...(call.idempotencyKey !== undefined ? { 'idempotency-key': call.idempotencyKey } : {}),
    },
    ...(payload !== undefined ? { body: payload } : {}),
  };
}
