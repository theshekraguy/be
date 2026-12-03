/**
 * The lesson screen's way to the server, with the radio-off fallback (I2, P105).
 * Starting a lesson tries the server first; only a network failure, for a lesson in a
 * downloaded pack, starts it on the device instead. From then on the session stays
 * offline: answers are graded by the engine and every step is queued for sync.
 */
import type {
  CompleteSessionRequest,
  CreateSessionRequest,
  CreateSessionResponse,
  LessonPackContent,
  SubmitAnswerRequest,
  SubmitAnswerResponse,
} from '@boro/schemas';
import { isNetworkFailure } from '../net/connectivity';
import {
  gradeOffline,
  OFFLINE_HEARTS,
  offlineLessonFrom,
  type OfflineLesson,
} from '../offline/offlineLesson';
import type { QueueableOperation, QueuedPayload } from '../offline/outbox';

export interface OfflinePlayDeps {
  readonly createOnline: () => Promise<CreateSessionResponse>;
  readonly findPack: (lessonId: string) => Promise<LessonPackContent | null>;
  readonly queue: <Op extends QueueableOperation>(
    operation: Op,
    payload: QueuedPayload<Op>,
    tzOffsetMinutes: number,
  ) => Promise<unknown>;
  readonly newSessionId: () => string;
}

export type Started =
  | { readonly mode: 'online'; readonly session: CreateSessionResponse }
  | {
      readonly mode: 'offline';
      readonly session: CreateSessionResponse;
      readonly lesson: OfflineLesson;
    };

/**
 * Starts the lesson. A failure that is not "no network", or no downloaded copy,
 * rethrows the server's error: the screen shows what it shows today.
 */
export async function startLesson(
  request: CreateSessionRequest,
  deps: OfflinePlayDeps,
): Promise<Started> {
  try {
    return { mode: 'online', session: await deps.createOnline() };
  } catch (err: unknown) {
    if (!isNetworkFailure(err)) throw err;
    const pack = await deps.findPack(request.lessonId);
    const lesson =
      pack === null ? null : offlineLessonFrom(pack, request.lessonId, deps.newSessionId());
    if (lesson === null) throw err;
    await deps.queue(
      'session.create',
      {
        sessionId: lesson.sessionId,
        body: {
          lessonId: lesson.lessonId,
          lessonVersionId: lesson.lessonVersionId,
          itemIds: [...lesson.itemIds],
          clientStartedAt: request.clientStartedAt,
          tzOffsetMinutes: request.tzOffsetMinutes,
        },
      },
      request.tzOffsetMinutes,
    );
    return {
      mode: 'offline',
      lesson,
      session: {
        sessionId: lesson.sessionId,
        mode: 'normal',
        items: [...lesson.items],
        hearts: OFFLINE_HEARTS,
        srsInjected: 0,
        // Nothing on the device expires it; the server judges it when it arrives.
        expiresAt: request.clientStartedAt,
      },
    };
  }
}

/** Grades on the device and queues the answer exactly as it would have been sent. */
export async function answerOffline(
  lesson: OfflineLesson,
  body: SubmitAnswerRequest,
  deps: Pick<OfflinePlayDeps, 'queue'>,
): Promise<SubmitAnswerResponse> {
  const graded = gradeOffline(lesson, body);
  if (graded === null) throw new Error('offline: ungradable item');
  await deps.queue('session.answer', { sessionId: lesson.sessionId, body }, body.tzOffsetMinutes);
  return graded;
}

/** Queues the completion; the rewards are the server's to compute when it syncs. */
export async function completeOffline(
  lesson: OfflineLesson,
  body: CompleteSessionRequest,
  deps: Pick<OfflinePlayDeps, 'queue'>,
): Promise<void> {
  await deps.queue('session.complete', { sessionId: lesson.sessionId, body }, body.tzOffsetMinutes);
}
