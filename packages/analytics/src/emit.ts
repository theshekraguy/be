import { EVENTS } from './events.js';
import type { EnvelopeProps, EventName, EventProps } from './events.js';

/**
 * `emit()` — typed, and it will not compile for an unregistered event (`05 §11.1`).
 *
 * This is the enforcement mechanism for `01 §8.4`: "Agents must not invent ad-hoc
 * event names." A convention cannot enforce that; a type can.
 *
 *   emit('learn.lesson_completed', { lessonId, xpEarned, mistakes, elapsedMs, perfect })
 *   emit('learn.lesson_finished', { … })   // ✗ does not compile — not registered
 *   emit('learn.lesson_completed', { xp: 10 })  // ✗ does not compile — wrong props
 *
 * The runtime also validates against the Zod schema, because the server receives
 * events from a client it does not control and a mobile build in the field can be
 * older than the registry.
 */

/** A privacy-scrubbed, validated event ready for a sink. */
export interface AnalyticsEvent {
  /** Client-generated. `01 §8.4`: client events must be idempotent on this. */
  readonly eventUuid: string;
  readonly name: EventName;
  readonly props: Readonly<Record<string, unknown>>;
  readonly envelope: EnvelopeProps;
}

export interface Sink {
  /** Buffered and flushed by the caller; this records one event. */
  capture(event: AnalyticsEvent): void;
}

export interface EmitterOptions {
  readonly sink: Sink;
  readonly envelope: () => EnvelopeProps;
  /** Injected, so the engine's determinism rules hold for anything that uses this. */
  readonly newUuid: () => string;
  /**
   * Called instead of throwing when an event fails validation.
   *
   * Analytics must never break a learning session. `01 §8.4` makes Postgres the
   * source of truth for progress and analytics only a mirror — so a malformed event
   * is dropped and reported, not raised into a lesson.
   */
  readonly onInvalid?: (name: string, issues: readonly string[]) => void;
}

/**
 * Props that must never be recorded, whatever a call site passes.
 *
 * `05 §10` bans logging `phone`, `email`, `token` and `audio`, and there is a lint
 * rule for it. This is the runtime backstop: a key matching one of these is stripped
 * before the event reaches a sink, so a mistake at one call site cannot put a
 * learner's email into a third-party analytics product.
 */
export const FORBIDDEN_PROP_PATTERN = /phone|email|token|password|audio|secret|otp/i;

export function scrubProps(props: Readonly<Record<string, unknown>>): {
  readonly props: Record<string, unknown>;
  readonly stripped: readonly string[];
} {
  const out: Record<string, unknown> = {};
  const stripped: string[] = [];
  for (const [key, value] of Object.entries(props)) {
    if (FORBIDDEN_PROP_PATTERN.test(key)) {
      stripped.push(key);
      continue;
    }
    out[key] = value;
  }
  return { props: out, stripped };
}

export interface Emitter {
  emit<N extends EventName>(name: N, props: EventProps<N>): void;
}

export function createEmitter(opts: EmitterOptions): Emitter {
  return {
    emit<N extends EventName>(name: N, props: EventProps<N>): void {
      // The type refuses an unregistered name, but `emit` is also reachable from
      // untyped JS inside the mobile bundle, and `EVENTS[name]` would then be
      // undefined. Dropping it is right: analytics must never fail a lesson.
      if (!Object.hasOwn(EVENTS, name)) {
        opts.onInvalid?.(name, ['unregistered event — see packages/analytics/src/events.ts']);
        return;
      }
      const schema = EVENTS[name];
      const parsed = schema.safeParse(props);

      if (!parsed.success) {
        opts.onInvalid?.(
          name,
          parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
        );
        return;
      }

      const { props: safe, stripped } = scrubProps(parsed.data as Record<string, unknown>);
      if (stripped.length > 0) {
        // Loud, because it means a call site tried to send something it must not.
        opts.onInvalid?.(
          name,
          stripped.map((k) => `${k}: stripped, forbidden by 05 §10`),
        );
      }

      opts.sink.capture({
        eventUuid: opts.newUuid(),
        name,
        props: safe,
        envelope: opts.envelope(),
      });
    },
  };
}

/** Validates an event arriving from a client, which may be an older build. */
export function validateIncoming(
  name: string,
  props: unknown,
): { ok: true; name: EventName; props: Record<string, unknown> } | { ok: false; reason: string } {
  // `Object.hasOwn`, not `name in EVENTS`: `in` walks the prototype chain, so a
  // client posting `{"name":"toString"}` would pass the check and then crash on
  // `.safeParse`. The name arrives over HTTP from a build we do not control.
  if (!Object.hasOwn(EVENTS, name)) return { ok: false, reason: `unregistered event: ${name}` };
  const schema = EVENTS[name as EventName];
  const parsed = schema.safeParse(props);
  if (!parsed.success) {
    return { ok: false, reason: parsed.error.issues.map((i) => i.message).join('; ') };
  }
  const { props: safe } = scrubProps(parsed.data as Record<string, unknown>);
  return { ok: true, name: name as EventName, props: safe };
}
