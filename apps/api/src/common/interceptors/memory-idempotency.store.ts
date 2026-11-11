import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import {
  IDEMPOTENCY_TTL_MS,
  type IdempotencyRecord,
  type IdempotencyStore,
} from './idempotency.types.js';

/**
 * In-memory idempotency store.
 *
 * `20 §5` removes Redis from v0.1, and the replacement it names is "in-memory `Map`
 * cache". That is adequate here because v0.1 runs ONE API process on one box, so
 * there is no second instance to be inconsistent with.
 *
 * ⚠️ The honest limitation: a process restart loses the window. A client retrying
 * across a deploy gets the award applied twice. For the real fix the store belongs in
 * Postgres — `06` has an `idempotency_keys` table shape for exactly this — and the
 * interface here is the seam, so swapping it is one provider binding. Raised as
 * ARQ1 in `05 §17`.
 */
@Injectable()
export class MemoryIdempotencyStore implements IdempotencyStore, OnModuleDestroy {
  private readonly logger = new Logger(MemoryIdempotencyStore.name);
  private readonly entries = new Map<string, { record: IdempotencyRecord; expiresAt: number }>();
  private readonly sweeper: NodeJS.Timeout;

  constructor(
    private readonly now: () => number = () => Date.now(),
    /** Bounded so a key-generating client cannot exhaust the heap. */
    private readonly maxEntries = 50_000,
    ttlMs = IDEMPOTENCY_TTL_MS,
    sweepIntervalMs = 10 * 60 * 1000,
  ) {
    this.ttlMs = ttlMs;
    this.sweeper = setInterval(() => this.sweep(), sweepIntervalMs);
    // Do not hold the event loop open for a cache sweep.
    this.sweeper.unref();
  }

  private readonly ttlMs: number;

  async get(key: string): Promise<IdempotencyRecord | null> {
    const hit = this.entries.get(key);
    if (hit === undefined) return null;
    if (hit.expiresAt <= this.now()) {
      this.entries.delete(key);
      return null;
    }
    return hit.record;
  }

  async set(key: string, record: IdempotencyRecord): Promise<void> {
    if (this.entries.size >= this.maxEntries) {
      this.sweep();
      // Still full after sweeping: drop the oldest insertion. A Map preserves
      // insertion order, so the first key is the oldest.
      if (this.entries.size >= this.maxEntries) {
        const oldest = this.entries.keys().next();
        if (oldest.done !== true) this.entries.delete(oldest.value);
        this.logger.warn(
          { size: this.entries.size },
          'idempotency store at capacity, evicting oldest',
        );
      }
    }
    this.entries.set(key, { record, expiresAt: this.now() + this.ttlMs });
  }

  /** Test seam. */
  get size(): number {
    return this.entries.size;
  }

  private sweep(): void {
    const t = this.now();
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= t) this.entries.delete(key);
    }
  }

  onModuleDestroy(): void {
    clearInterval(this.sweeper);
    this.entries.clear();
  }
}
