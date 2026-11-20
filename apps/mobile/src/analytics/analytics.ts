/**
 * The analytics client. `01 §8.4`: client events are buffered and flushed, and must
 * be idempotent on `event_uuid`.
 *
 * The sink is `nullSink` until the ingest endpoint exists. That is a deliberate
 * seam rather than a stub: `05 §11` makes PostHog optional and requires the app to
 * work without it, so "no sink configured" is a supported state, not a gap.
 */
import { randomUUID } from 'expo-crypto';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { BufferedSink, createEmitter, nullSink, type Emitter } from '@boro/analytics';
import type { Locale } from '@boro/i18n';

let sessionId: string | null = null;

export function startAnalyticsSession(): string {
  sessionId = randomUUID();
  return sessionId;
}

export interface AnalyticsContext {
  readonly userId: string | null;
  readonly locale: Locale;
}

/**
 * Overwritten as the learner signs in or changes language. `bn` is only the
 * value until the root layout has read settings (`01 §9`); it is not a second
 * locale store for copy.
 */
let context: AnalyticsContext = { userId: null, locale: 'bn' };

export function setAnalyticsContext(next: Partial<AnalyticsContext>): void {
  context = { ...context, ...next };
}

/**
 * Batches of 20, which is roughly one lesson's events — small enough that a crash
 * loses little, large enough not to wake the radio per answer on a 3G connection.
 */
const sink = new BufferedSink((batch) => {
  // T-032 will post these through the outbox so an offline flush replays exactly
  // once. Until then they go to the null sink rather than being dropped silently
  // somewhere harder to find.
  for (const event of batch) nullSink.capture(event);
}, 20);

export const analytics: Emitter = createEmitter({
  sink,
  newUuid: randomUUID,
  envelope: () => ({
    userId: context.userId,
    sessionId,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    appVersion: Constants.expoConfig?.version ?? '0.0.0',
    locale: context.locale,
    tsClient: new Date().toISOString(),
    experimentAssignments: [],
  }),
  onInvalid: (name, issues) => {
    // Not `console.log` (CLAUDE.md §5) and not thrown: a malformed event must never
    // reach a learner as an error. T-005's logger replaces this.
    if (__DEV__) throw new Error(`analytics: ${name} — ${issues.join('; ')}`);
  },
});
