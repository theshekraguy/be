/**
 * The path as the device knows it while offline work is unsent — I2, `05 §8.3`.
 * Pure: the hook (`useOfflinePath.ts`) supplies the server's last path and the outbox.
 *
 * A lesson finished from a downloaded pack is only queued: the server learns of it at
 * the next sync, and until then its last path still says the NEXT lesson is locked. So
 * with the radio off a learner could play one lesson of a downloaded unit and no more
 * (founder phone pass, 2026-12-05). The device therefore marks a lesson whose
 * completion is still in the outbox as complete, and re-derives every node with the
 * engine's own `pathStatuses` — the function the server's path uses (P60) — so the
 * next lesson opens exactly as it will once the server has the completion.
 *
 * The server stays the truth (I8): nothing here is sent, and once the outbox has sent
 * the completion every query refetches (P103) and the server's path replaces this one.
 * A lesson complete on the server is never shown as anything else (I4).
 */
import { pathStatuses } from '@boro/learning-engine';
import {
  SyncSessionCompletePayload,
  SyncSessionCreatePayload,
  type PathResponse,
} from '@boro/schemas';

/** The parts of an outbox row this reads. */
export interface QueuedRow {
  readonly operation: string;
  readonly payload: string;
}

/**
 * Lessons with a completion still in the outbox. A `session.complete` names only its
 * session; the lesson comes from that session's queued `session.create` (an offline
 * session is created on the device, P105). A completion whose create already reached
 * the server is not counted: that window closes at the same sync, which refetches.
 */
export function lessonsCompletedOffline(rows: readonly QueuedRow[]): ReadonlySet<string> {
  const lessonBySession = new Map<string, string>();
  const completed: string[] = [];
  for (const row of rows) {
    if (row.operation === 'session.create') {
      const parsed = SyncSessionCreatePayload.safeParse(parseJson(row.payload));
      if (parsed.success) lessonBySession.set(parsed.data.sessionId, parsed.data.body.lessonId);
    } else if (row.operation === 'session.complete') {
      const parsed = SyncSessionCompletePayload.safeParse(parseJson(row.payload));
      if (parsed.success) completed.push(parsed.data.sessionId);
    }
  }
  const out = new Set<string>();
  for (const sessionId of completed) {
    const lessonId = lessonBySession.get(sessionId);
    if (lessonId !== undefined) out.add(lessonId);
  }
  return out;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * The server's path with `completed` lessons counted as finished, every node
 * re-derived in teaching order. Returns the same object when nothing changes, so a
 * screen keyed on it does not re-render for nothing.
 */
export function withOfflineCompletions(
  path: PathResponse,
  completed: ReadonlySet<string>,
): PathResponse {
  const touches = path.units.some((u) =>
    u.lessons.some((l) => completed.has(l.id) && l.status !== 'complete'),
  );
  if (!touches) return path;
  const done = (l: PathResponse['units'][number]['lessons'][number]): boolean =>
    l.status === 'complete' || completed.has(l.id);
  const statuses = pathStatuses(
    path.units.flatMap((u) => u.lessons.map((l) => ({ id: l.id, completed: done(l) }))),
  );
  let currentLessonId: string | null = null;
  for (const [id, status] of statuses) if (status === 'current') currentLessonId = id;
  return {
    units: path.units.map((u) => ({
      ...u,
      lessons: u.lessons.map((l) => ({
        ...l,
        status: statuses.get(l.id) ?? l.status,
        timesCompleted: done(l) ? Math.max(l.timesCompleted, 1) : l.timesCompleted,
      })),
    })),
    currentLessonId,
  };
}

/**
 * Home's next lesson (`GET /v1/me/progress`) while offline work is unsent: the server's
 * pick, unless that lesson is already finished on this device — then the device's
 * path decides, the same way the server will once it has the completion.
 */
export function nextLessonWithOffline(
  serverNext: string | null,
  devicePath: PathResponse | undefined,
  completed: ReadonlySet<string>,
): string | null {
  if (serverNext === null || !completed.has(serverNext) || devicePath === undefined) {
    return serverNext;
  }
  return devicePath.currentLessonId;
}
