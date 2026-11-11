import { describe, expect, it, vi } from 'vitest';
import {
  BufferedSink,
  EVENTS,
  EVENT_NAMES,
  EVENT_NAME_PATTERN,
  EnvelopeProps,
  FORBIDDEN_PROP_PATTERN,
  MemorySink,
  createEmitter,
  nullSink,
  scrubProps,
  validateIncoming,
  type EventName,
} from '../index.js';

const ENVELOPE = {
  userId: '018f3a2b-0000-7000-8000-000000000001',
  sessionId: '018f3a2b-0000-7000-8000-000000000002',
  platform: 'android',
  appVersion: '0.1.0',
  locale: 'bn',
  tsClient: '2026-03-01T04:00:00.000Z',
  experimentAssignments: [],
} as const;

function harness() {
  const sink = new MemorySink();
  const invalid: { name: string; issues: readonly string[] }[] = [];
  let n = 0;
  const emitter = createEmitter({
    sink,
    envelope: () => EnvelopeProps.parse(ENVELOPE),
    newUuid: () => `uuid-${++n}`,
    onInvalid: (name, issues) => invalid.push({ name, issues }),
  });
  return { sink, emitter, invalid };
}

describe('the registry', () => {
  it('registers at least one event per MVP domain', () => {
    const domains = new Set(EVENT_NAMES.map((n) => n.split('.')[0]));
    for (const d of ['onboarding', 'learn', 'review', 'forest', 'gamify', 'app']) {
      expect(domains, `no events in the ${d} domain`).toContain(d);
    }
  });

  it('names every event domain.object_action (01 §8.4)', () => {
    for (const name of EVENT_NAMES) {
      expect(name, `${name} is not domain.object_action`).toMatch(EVENT_NAME_PATTERN);
    }
  });

  it('rejects the naming mistakes the pattern exists to catch', () => {
    for (const bad of [
      'lessonCompleted', // no domain
      'learn.lessonCompleted', // camelCase
      'learn.completed', // no object
      'Learn.lesson_completed', // capitalised
      'learn.lesson_completed.extra', // nested
      'learn-lesson_completed', // wrong separator
    ]) {
      expect(EVENT_NAME_PATTERN.test(bad), `${bad} should not match`).toBe(false);
    }
  });

  it('exposes a Zod schema for every name, and no stragglers', () => {
    expect(EVENT_NAMES.length).toBe(Object.keys(EVENTS).length);
    for (const name of EVENT_NAMES) {
      expect(typeof EVENTS[name].safeParse).toBe('function');
    }
  });

  it('never carries a forbidden key in a registered schema (05 §10)', () => {
    // The registry is the design-time guard; scrubProps is the runtime one. If an
    // event is DEFINED with a `phone` prop, the lint rule was worked around.
    for (const name of EVENT_NAMES) {
      const shape = (EVENTS[name] as { shape?: Record<string, unknown> }).shape ?? {};
      for (const key of Object.keys(shape)) {
        expect(FORBIDDEN_PROP_PATTERN.test(key), `${name}.${key} is forbidden`).toBe(false);
      }
    }
  });
});

describe('the envelope', () => {
  it('parses the documented shape', () => {
    expect(EnvelopeProps.parse(ENVELOPE).platform).toBe('android');
  });

  it('defaults experimentAssignments so a call site cannot forget it', () => {
    const { experimentAssignments: _omit, ...rest } = ENVELOPE;
    expect(EnvelopeProps.parse(rest).experimentAssignments).toEqual([]);
  });

  it('allows a null userId, because onboarding events precede the account', () => {
    expect(EnvelopeProps.parse({ ...ENVELOPE, userId: null }).userId).toBeNull();
  });

  it('refuses a locale outside I1', () => {
    expect(EnvelopeProps.safeParse({ ...ENVELOPE, locale: 'hi' }).success).toBe(false);
  });

  it('refuses a missing appVersion, which makes a funnel unreadable', () => {
    expect(EnvelopeProps.safeParse({ ...ENVELOPE, appVersion: '' }).success).toBe(false);
  });
});

describe('emit', () => {
  it('captures a valid event with an envelope and a uuid', () => {
    const { sink, emitter, invalid } = harness();
    emitter.emit('app.session_started', { coldStart: true, startupMs: 1200 });
    expect(invalid).toEqual([]);
    const [event] = sink.all();
    expect(event?.name).toBe('app.session_started');
    expect(event?.eventUuid).toBe('uuid-1');
    expect(event?.envelope.platform).toBe('android');
    expect(event?.props).toEqual({ coldStart: true, startupMs: 1200 });
  });

  it('gives every event its own uuid, so a flush is idempotent (01 §8.4)', () => {
    const { sink, emitter } = harness();
    emitter.emit('app.session_started', { coldStart: true, startupMs: 800 });
    emitter.emit('app.session_started', { coldStart: false, startupMs: 40 });
    expect(new Set(sink.all().map((e) => e.eventUuid)).size).toBe(2);
  });

  it('drops an invalid event rather than throwing — analytics never fails a lesson', () => {
    const { sink, emitter, invalid } = harness();
    expect(() =>
      // @ts-expect-error -- the wrong props must not compile either
      emitter.emit('app.session_started', { coldStart: 'yes' }),
    ).not.toThrow();
    expect(sink.all()).toHaveLength(0);
    expect(invalid[0]?.name).toBe('app.session_started');
    expect(invalid[0]?.issues.join()).toContain('coldStart');
  });

  it('does not compile for an unregistered event (05 §11.1)', () => {
    // The assertion here is the `@ts-expect-error`: `pnpm typecheck` fails if either
    // call becomes legal, which is the whole enforcement mechanism. The closure is
    // never invoked, because at runtime these names are simply absent.
    const neverRun = (): void => {
      const { emitter } = harness();
      // @ts-expect-error -- 'learn.lesson_finished' is not in the registry
      emitter.emit('learn.lesson_finished', {});
      // @ts-expect-error -- an invented domain is equally refused
      emitter.emit('vibes.thing_happened', {});
    };
    expect(typeof neverRun).toBe('function');
  });

  it('drops an unregistered name reaching it from untyped JS', () => {
    const { sink, emitter, invalid } = harness();
    (emitter as { emit: (n: string, p: unknown) => void }).emit('learn.lesson_finished', {});
    expect(sink.all()).toHaveLength(0);
    expect(invalid[0]?.issues[0]).toContain('unregistered event');
  });

  it('re-reads the envelope per event, because locale and session change mid-run', () => {
    const sink = new MemorySink();
    const envelope = vi
      .fn<() => ReturnType<typeof EnvelopeProps.parse>>()
      .mockReturnValueOnce(EnvelopeProps.parse(ENVELOPE))
      .mockReturnValueOnce(EnvelopeProps.parse({ ...ENVELOPE, locale: 'en' }));
    const emitter = createEmitter({ sink, envelope, newUuid: () => 'u', onInvalid: undefined });
    emitter.emit('app.session_started', { coldStart: true, startupMs: 800 });
    emitter.emit('app.session_started', { coldStart: false, startupMs: 40 });
    expect(sink.all().map((e) => e.envelope.locale)).toEqual(['bn', 'en']);
  });

  it('survives having no onInvalid handler', () => {
    const sink = new MemorySink();
    const emitter = createEmitter({
      sink,
      envelope: () => EnvelopeProps.parse(ENVELOPE),
      newUuid: () => 'u',
    });
    // @ts-expect-error -- deliberately wrong
    expect(() => emitter.emit('app.session_started', {})).not.toThrow();
    expect(sink.all()).toHaveLength(0);
  });
});

describe('scrubProps — the runtime backstop for 05 §10', () => {
  it('strips every banned key', () => {
    const { props, stripped } = scrubProps({
      phone: '+8801700000000',
      email: 'a@b.test',
      accessToken: 'secret',
      audioUrl: 'https://x.test/a.m4a',
      otp: '123456',
      lessonId: 'keep-me',
    });
    expect(props).toEqual({ lessonId: 'keep-me' });
    expect([...stripped].sort()).toEqual(
      ['accessToken', 'audioUrl', 'email', 'otp', 'phone'].sort(),
    );
  });

  it('matches case-insensitively and inside a longer key', () => {
    expect(scrubProps({ userEmail: 'x', PhoneNumber: 'y' }).props).toEqual({});
  });

  it('keeps a benign key that merely looks adjacent', () => {
    expect(Object.keys(scrubProps({ audienceSize: 1, tokenised: 2 }).props)).toEqual([
      'audienceSize',
    ]);
  });

  it('never reaches a sink with a forbidden key, because every schema strips unknowns', () => {
    // Two layers guard `05 §10`. This asserts the FIRST: a `z.object` strips keys it
    // does not declare, so a forbidden prop passed by mistake is gone before
    // `scrubProps` is consulted. `scrubProps` stays as the backstop for the day
    // someone adds a passthrough or catchall event — and this test fails then,
    // which is the point.
    const { sink, emitter, invalid } = harness();
    (emitter as { emit: (n: string, p: unknown) => void }).emit('app.session_started', {
      coldStart: true,
      startupMs: 800,
      phone: '+8801700000000',
      email: 'a@b.test',
    });
    expect(sink.all()[0]?.props).toEqual({ coldStart: true, startupMs: 800 });
    expect(invalid).toEqual([]);

    for (const name of EVENT_NAMES) {
      const def = (EVENTS[name] as unknown as { _zod?: { def?: { catchall?: unknown } } })._zod;
      expect(def?.def?.catchall, `${name} must not be passthrough`).toBeUndefined();
    }
  });
});

describe('validateIncoming — the server receives events from builds it does not control', () => {
  it('accepts a registered event', () => {
    const r = validateIncoming('app.session_started', { coldStart: true, startupMs: 900 });
    expect(r.ok).toBe(true);
  });

  it('rejects an unregistered name instead of inventing a column', () => {
    const r = validateIncoming('learn.lesson_finished', {});
    expect(r).toEqual({ ok: false, reason: 'unregistered event: learn.lesson_finished' });
  });

  it('rejects bad props with a reason', () => {
    const r = validateIncoming('app.session_started', { coldStart: 'yes' });
    expect(r.ok).toBe(false);
  });

  it('scrubs a forbidden prop an old client may still send', () => {
    const r = validateIncoming('app.session_started', {
      coldStart: true,
      startupMs: 900,
      phone: '+8801700000000',
    });
    expect(r.ok && 'phone' in r.props).toBe(false);
  });

  it('is not fooled by a prototype key', () => {
    expect(validateIncoming('toString', {}).ok).toBe(false);
    expect(validateIncoming('constructor', {}).ok).toBe(false);
  });
});

describe('sinks', () => {
  it('nullSink records nothing, so the API boots without PostHog (05 §11)', () => {
    expect(() =>
      nullSink.capture({
        eventUuid: 'u',
        name: 'app.session_started' as EventName,
        props: {},
        envelope: EnvelopeProps.parse(ENVELOPE),
      }),
    ).not.toThrow();
  });

  it('MemorySink filters by name and clears', () => {
    const { sink, emitter } = harness();
    emitter.emit('app.session_started', { coldStart: true, startupMs: 800 });
    expect(sink.byName('app.session_started')).toHaveLength(1);
    expect(sink.byName('app.lite_mode_enabled')).toHaveLength(0);
    sink.clear();
    expect(sink.all()).toHaveLength(0);
  });

  it('BufferedSink flushes at the batch size', () => {
    const batches: number[] = [];
    const buffered = new BufferedSink((b) => batches.push(b.length), 3);
    const emitter = createEmitter({
      sink: buffered,
      envelope: () => EnvelopeProps.parse(ENVELOPE),
      newUuid: () => 'u',
    });
    for (let i = 0; i < 7; i++)
      emitter.emit('app.session_started', { coldStart: false, startupMs: 40 });
    expect(batches).toEqual([3, 3]);
    expect(buffered.pending).toBe(1);
    buffered.flush();
    expect(batches).toEqual([3, 3, 1]);
  });

  it('flushing an empty buffer is a no-op, not an empty request', () => {
    const batches: number[] = [];
    new BufferedSink((b) => batches.push(b.length), 3).flush();
    expect(batches).toEqual([]);
  });

  it('bounds the buffer, so a week offline cannot exhaust memory (I2)', () => {
    const flushed: string[][] = [];
    // batchSize above maxBuffer, so nothing auto-flushes and the cap is what acts.
    const buffered = new BufferedSink((b) => flushed.push(b.map((e) => e.eventUuid)), 1000, 4);
    for (let i = 0; i < 10; i++) {
      buffered.capture({
        eventUuid: `u-${i}`,
        name: 'app.session_started' as EventName,
        props: {},
        envelope: EnvelopeProps.parse(ENVELOPE),
      });
    }
    expect(buffered.pending).toBe(4);
    buffered.flush();
    // Oldest dropped: recent behaviour is what analysis needs, and progress is in
    // Postgres regardless (I3 — analytics is a mirror).
    expect(flushed[0]).toEqual(['u-6', 'u-7', 'u-8', 'u-9']);
  });

  it('does not resend a batch when the flush function throws', () => {
    let calls = 0;
    const buffered = new BufferedSink(() => {
      calls++;
      throw new Error('network down');
    }, 1);
    expect(() =>
      buffered.capture({
        eventUuid: 'u',
        name: 'app.session_started' as EventName,
        props: {},
        envelope: EnvelopeProps.parse(ENVELOPE),
      }),
    ).toThrow('network down');
    expect(buffered.pending).toBe(0);
    buffered.flush();
    expect(calls).toBe(1);
  });
});
