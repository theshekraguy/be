export const IDEMPOTENT_METADATA = 'boro:idempotent';

/** `05 §4.3`: stored responses are replayed for 48 hours. */
export const IDEMPOTENCY_TTL_MS = 48 * 60 * 60 * 1000;

export interface IdempotencyRecord {
  /** SHA-256 of the request body, so key reuse with a different body is detected. */
  readonly fingerprint: string;
  readonly response: unknown;
}

export interface IdempotencyStore {
  get(key: string): Promise<IdempotencyRecord | null>;
  set(key: string, record: IdempotencyRecord): Promise<void>;
}
