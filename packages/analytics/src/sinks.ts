import type { AnalyticsEvent, Sink } from './emit.js';

/**
 * Sinks. `05 §11` makes PostHog optional and the API must boot without it, so the
 * no-op sink is a first-class implementation rather than a test double.
 */

/** Records nothing. What runs when PostHog is not configured. */
export const nullSink: Sink = { capture: () => undefined };

/** Keeps events in memory. For tests, and for the admin dashboard's local preview. */
export class MemorySink implements Sink {
  private readonly events: AnalyticsEvent[] = [];

  capture(event: AnalyticsEvent): void {
    this.events.push(event);
  }

  all(): readonly AnalyticsEvent[] {
    return this.events;
  }

  byName(name: string): readonly AnalyticsEvent[] {
    return this.events.filter((e) => e.name === name);
  }

  clear(): void {
    this.events.length = 0;
  }
}

/**
 * Buffers and flushes in batches — `01 §8.4`: "Client events are buffered and
 * flushed; they must be idempotent on `event_uuid`."
 *
 * The buffer is BOUNDED. A device offline for a week with an unbounded buffer either
 * exhausts memory or produces a flush too large to accept, and I2 means that device
 * is a normal case rather than an edge one. Oldest events are dropped first: recent
 * behaviour is what analysis needs, and progress is in Postgres regardless.
 */
export class BufferedSink implements Sink {
  private buffer: AnalyticsEvent[] = [];

  constructor(
    private readonly flushFn: (batch: readonly AnalyticsEvent[]) => void,
    private readonly batchSize = 20,
    private readonly maxBuffer = 500,
  ) {}

  capture(event: AnalyticsEvent): void {
    this.buffer.push(event);
    if (this.buffer.length > this.maxBuffer) {
      this.buffer = this.buffer.slice(this.buffer.length - this.maxBuffer);
    }
    if (this.buffer.length >= this.batchSize) this.flush();
  }

  flush(): void {
    if (this.buffer.length === 0) return;
    const batch = this.buffer;
    // Cleared BEFORE the flush call, so a throwing sink cannot cause the same batch
    // to be sent twice. Idempotency on `eventUuid` covers the other direction.
    this.buffer = [];
    this.flushFn(batch);
  }

  get pending(): number {
    return this.buffer.length;
  }
}
