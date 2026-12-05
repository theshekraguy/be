import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { PathResponse } from '@boro/schemas';
import {
  lessonsCompletedOffline,
  nextLessonWithOffline,
  withOfflineCompletions,
} from '../pathMirror';

const U1 = '01932000-0000-7000-8100-010000000001';
const L = (n: number): string =>
  `01932000-0000-7000-8100-0200000001${n.toString(16).padStart(2, '0')}`;
const S1 = '01932000-0000-7000-8000-00000000a001';
const S2 = '01932000-0000-7000-8000-00000000a002';
const VERSION = '01932000-0000-7000-8000-00000000b001';
const AT = '2026-12-05T06:00:00.000Z';

function lesson(n: number, status: 'complete' | 'current' | 'locked') {
  return {
    id: L(n),
    ordinal: n,
    kind: 'lesson',
    estimatedMinutes: 3,
    status,
    timesCompleted: status === 'complete' ? 1 : 0,
    title: null,
  };
}

/** A downloaded unit, as the server last described it: lesson 1 is next. */
const PATH: PathResponse = {
  units: [
    {
      id: U1,
      ordinal: 2,
      cefr: 'A1',
      icon: null,
      colorToken: null,
      title: null,
      lessons: [
        lesson(1, 'current'),
        lesson(2, 'locked'),
        lesson(3, 'locked'),
        lesson(4, 'locked'),
      ],
    },
  ],
  currentLessonId: L(1),
};

const create = (sessionId: string, lessonId: string) => ({
  operation: 'session.create',
  payload: JSON.stringify({
    sessionId,
    body: {
      lessonId,
      lessonVersionId: VERSION,
      itemIds: [VERSION],
      clientStartedAt: AT,
      tzOffsetMinutes: 360,
    },
  }),
});
const complete = (sessionId: string) => ({
  operation: 'session.complete',
  payload: JSON.stringify({
    sessionId,
    body: {
      clientCompletedAt: AT,
      tzOffsetMinutes: 360,
      answers: [
        { itemId: VERSION, correct: true, attempts: 1, elapsedMs: 4000, skillKey: 'vocabulary' },
      ],
    },
  }),
});
const answer = (sessionId: string) => ({
  operation: 'session.answer',
  payload: JSON.stringify({ sessionId, body: {} }),
});

const statuses = (p: PathResponse) => p.units.flatMap((u) => u.lessons.map((l) => l.status));

describe('lessonsCompletedOffline', () => {
  it('names the lesson of every queued completion, by its queued session', () => {
    const rows = [create(S1, L(1)), answer(S1), complete(S1), create(S2, L(2)), answer(S2)];
    expect([...lessonsCompletedOffline(rows)]).toEqual([L(1)]);
  });

  it('ignores a completion whose session it cannot name, and a row it cannot read', () => {
    const rows = [
      complete(S2),
      { operation: 'session.complete', payload: '{not json' },
      { operation: 'session.create', payload: JSON.stringify({ sessionId: 'x' }) },
      { operation: 'word.capture', payload: '{}' },
    ];
    expect(lessonsCompletedOffline(rows).size).toBe(0);
  });
});

describe('withOfflineCompletions', () => {
  // The founder's phone pass, 2026-12-05: one lesson of a downloaded unit, and no more.
  it('opens the next lesson of the unit once a lesson is finished offline', () => {
    const device = withOfflineCompletions(PATH, new Set([L(1)]));
    expect(statuses(device)).toEqual(['complete', 'current', 'locked', 'locked']);
    expect(device.currentLessonId).toBe(L(2));
    expect(device.units[0]?.lessons[0]?.timesCompleted).toBe(1);
  });

  it('keeps opening lessons as each one is finished offline, to the end of the unit', () => {
    const device = withOfflineCompletions(PATH, new Set([L(1), L(2), L(3), L(4)]));
    expect(statuses(device)).toEqual(['complete', 'complete', 'complete', 'complete']);
    expect(device.currentLessonId).toBeNull();
  });

  it('returns the server path itself when nothing on the device changes it', () => {
    expect(withOfflineCompletions(PATH, new Set())).toBe(PATH);
    const done = withOfflineCompletions(PATH, new Set([L(1)]));
    // The server has caught up: the same completion changes nothing more.
    expect(withOfflineCompletions(done, new Set([L(1)]))).toBe(done);
  });

  it('agrees with the server once it has the completions, and never undoes one (I4)', () => {
    /** The server's own rule (P60): finished, then the first unfinished, then locked. */
    const derive = (done: readonly boolean[]) => {
      const first = done.indexOf(false);
      return done.map((d, i) => (d ? 'complete' : i === first ? 'current' : 'locked'));
    };
    fc.assert(
      fc.property(
        fc
          .array(fc.boolean(), { minLength: 1, maxLength: 8 })
          .chain((server) =>
            fc.tuple(
              fc.constant(server),
              fc.array(fc.boolean(), { minLength: server.length, maxLength: server.length }),
            ),
          ),
        ([server, device]) => {
          const lessons = derive(server).map((status, i) => lesson(i + 1, status));
          const path: PathResponse = {
            units: [{ ...(PATH.units[0] as PathResponse['units'][number]), lessons }],
            currentLessonId: lessons.find((l) => l.status === 'current')?.id ?? null,
          };
          const completed = new Set(lessons.filter((_, i) => device[i] === true).map((l) => l.id));
          const out = withOfflineCompletions(path, completed);
          const union = server.map((d, i) => d || device[i] === true);
          expect(statuses(out)).toEqual(derive(union));
          expect(out.currentLessonId).toBe(lessons[union.indexOf(false)]?.id ?? null);
        },
      ),
    );
  });
});

describe('nextLessonWithOffline', () => {
  const device = withOfflineCompletions(PATH, new Set([L(1)]));

  it("moves home's next lesson past one finished on this device", () => {
    expect(nextLessonWithOffline(L(1), device, new Set([L(1)]))).toBe(L(2));
  });

  it("keeps the server's pick otherwise", () => {
    expect(nextLessonWithOffline(L(1), device, new Set())).toBe(L(1));
    expect(nextLessonWithOffline(L(3), device, new Set([L(1)]))).toBe(L(3));
    expect(nextLessonWithOffline(null, device, new Set([L(1)]))).toBeNull();
    expect(nextLessonWithOffline(L(1), undefined, new Set([L(1)]))).toBe(L(1));
  });
});
