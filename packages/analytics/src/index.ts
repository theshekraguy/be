/**
 * `packages/analytics` — ring 3, the typed event registry.
 *
 * `01 §8.4` and `05 §11.1`: one taxonomy, no ad-hoc event names, and `emit()` will
 * not compile for an unregistered event. Analytics is a MIRROR — Postgres is the
 * source of truth for progress, and nothing here may fail a learning session.
 */
export { EVENTS, EVENT_NAMES, EVENT_NAME_PATTERN, EnvelopeProps } from './events.js';
export type { EventName, EventProps } from './events.js';

export { FORBIDDEN_PROP_PATTERN, createEmitter, scrubProps, validateIncoming } from './emit.js';
export type { AnalyticsEvent, Emitter, EmitterOptions, Sink } from './emit.js';

export { BufferedSink, MemorySink, nullSink } from './sinks.js';
