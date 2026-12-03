import { describe, expect, it } from 'vitest';
import {
  LessonPackContent,
  SubmitAnswerResponse,
  SyncSessionAnswerPayload,
  SyncSessionCompletePayload,
  SyncSessionCreatePayload,
  type CreateSessionRequest,
  type CreateSessionResponse,
  type SubmitAnswerRequest,
} from '@boro/schemas';
import { ApiError } from '../../api/errors';
import { gradeOffline, offlineLessonFrom, OFFLINE_HEARTS } from '../../offline/offlineLesson';
import { answerOffline, completeOffline, startLesson, type OfflinePlayDeps } from '../offlinePlay';

const UNIT = '01932000-0000-7000-8000-0000000000c1';
const LESSON = '01932000-0000-7000-8000-0000000000a1';
const VERSION = '01932000-0000-7000-8000-0000000000d1';
const ITEM_A = '01932000-0000-7000-8000-0000000000b1';
const ITEM_B = '01932000-0000-7000-8000-0000000000b2';
const SESSION = '01932000-0000-7000-8000-0000000000f1';

function mcq(itemId: string, ordinal: number) {
  return {
    itemId,
    ordinal,
    exercise: {
      id: itemId,
      type: 'mcq_text',
      skillKey: 'vocabulary',
      prompt: { bn: 'প্রশ্ন', en: 'Question' },
      options: [
        { id: 'a', text: 'right' },
        { id: 'b', text: 'wrong' },
        { id: 'c', text: 'also wrong' },
      ],
    },
    answerKey: { exerciseId: itemId, type: 'mcq_text', correct: 'a', alternates: [] },
    wordId: null,
    senseId: null,
    skillId: null,
  };
}

// Item B is authored second but listed first: the pack's order is the snapshot's.
const PACK = LessonPackContent.parse({
  packId: '01932000-0000-7000-8000-0000000000e9',
  unitId: UNIT,
  version: 1,
  lessons: [
    {
      lessonId: LESSON,
      lessonVersionId: VERSION,
      version: 3,
      ordinal: 1,
      kind: 'lesson',
      title: null,
      items: [mcq(ITEM_B, 2), mcq(ITEM_A, 1)],
    },
  ],
});

const REQUEST: CreateSessionRequest = {
  lessonId: LESSON,
  mode: 'normal',
  clientStartedAt: '2026-12-04T06:00:00.000Z',
  tzOffsetMinutes: 360,
};

const answer = (itemId: string, optionId: string): SubmitAnswerRequest => ({
  itemId,
  answer: { kind: 'option' as const, optionId },
  elapsedMs: 1200,
  attemptNo: 1,
  usedHint: false,
  usedExplain: false,
  clientTs: '2026-12-04T06:01:00.000Z',
  tzOffsetMinutes: 360,
});

function deps(over: Partial<OfflinePlayDeps> = {}) {
  const queued: { operation: string; payload: unknown; tz: number }[] = [];
  const d: OfflinePlayDeps = {
    createOnline: async () => {
      throw new ApiError('NETWORK', 0);
    },
    findPack: async () => PACK,
    queue: async (operation, payload, tz) => {
      queued.push({ operation, payload, tz });
    },
    newSessionId: () => SESSION,
    ...over,
  };
  return { d, queued };
}

describe('offlineLessonFrom', () => {
  it('keeps the pack order and the version the device has', () => {
    const lesson = offlineLessonFrom(PACK, LESSON, SESSION);
    expect(lesson?.itemIds).toEqual([ITEM_B, ITEM_A]);
    expect(lesson?.items.map((i) => i.position)).toEqual([0, 1]);
    expect(lesson?.lessonVersionId).toBe(VERSION);
  });

  it('is null for a lesson the pack does not hold', () => {
    expect(offlineLessonFrom(PACK, ITEM_A, SESSION)).toBeNull();
  });
});

describe('gradeOffline', () => {
  const lesson = offlineLessonFrom(PACK, LESSON, SESSION)!;

  it('grades with the engine and reveals nothing on a right answer', () => {
    const res = gradeOffline(lesson, answer(ITEM_A, 'a'));
    expect(SubmitAnswerResponse.parse(res)).toMatchObject({ correct: true, matchKind: 'exact' });
    expect(res?.expected).toBeUndefined();
    expect(res?.hearts).toEqual(OFFLINE_HEARTS);
  });

  it('reveals the answer on a miss', () => {
    expect(gradeOffline(lesson, answer(ITEM_A, 'b'))).toMatchObject({
      correct: false,
      expected: 'a',
    });
  });

  it('is null for an item not in the lesson', () => {
    expect(gradeOffline(lesson, answer(LESSON, 'a'))).toBeNull();
  });
});

describe('startLesson', () => {
  it('is online when the server answers, and queues nothing', async () => {
    const online = { sessionId: 'online' } as unknown as CreateSessionResponse;
    const { d, queued } = deps({ createOnline: async () => online });
    expect(await startLesson(REQUEST, d)).toEqual({ mode: 'online', session: online });
    expect(queued).toEqual([]);
  });

  it('falls back to the pack on a network failure and queues session.create', async () => {
    const { d, queued } = deps();
    const started = await startLesson(REQUEST, d);
    expect(started.mode).toBe('offline');
    expect(started.session).toMatchObject({ sessionId: SESSION, hearts: OFFLINE_HEARTS });
    expect(queued).toHaveLength(1);
    expect(queued[0]?.operation).toBe('session.create');
    expect(SyncSessionCreatePayload.parse(queued[0]?.payload)).toEqual({
      sessionId: SESSION,
      body: {
        lessonId: LESSON,
        lessonVersionId: VERSION,
        itemIds: [ITEM_B, ITEM_A],
        clientStartedAt: REQUEST.clientStartedAt,
        tzOffsetMinutes: 360,
      },
    });
  });

  it("rethrows the server's refusal: only a missing network goes offline", async () => {
    const { d, queued } = deps({
      createOnline: async () => {
        throw new ApiError('LESSON_LOCKED', 403);
      },
    });
    await expect(startLesson(REQUEST, d)).rejects.toMatchObject({ code: 'LESSON_LOCKED' });
    expect(queued).toEqual([]);
  });

  it('rethrows the network failure when no downloaded pack holds the lesson', async () => {
    const { d, queued } = deps({ findPack: async () => null });
    await expect(startLesson(REQUEST, d)).rejects.toMatchObject({ code: 'NETWORK' });
    expect(queued).toEqual([]);
  });
});

describe('answerOffline and completeOffline', () => {
  const lesson = offlineLessonFrom(PACK, LESSON, SESSION)!;

  it('queues each answer exactly as it would have been sent', async () => {
    const { d, queued } = deps();
    const body = answer(ITEM_B, 'b');
    const res = await answerOffline(lesson, body, d);
    expect(res.correct).toBe(false);
    expect(queued[0]?.operation).toBe('session.answer');
    expect(SyncSessionAnswerPayload.parse(queued[0]?.payload)).toEqual({
      sessionId: SESSION,
      body,
    });
  });

  it('queues nothing for an item it cannot grade', async () => {
    const { d, queued } = deps();
    await expect(answerOffline(lesson, answer(LESSON, 'a'), d)).rejects.toThrow();
    expect(queued).toEqual([]);
  });

  it('queues the completion with its own offset', async () => {
    const { d, queued } = deps();
    const body = {
      answers: [
        {
          itemId: ITEM_B,
          skillKey: 'vocabulary' as const,
          attempts: 1,
          correct: true,
          elapsedMs: 900,
        },
      ],
      clientCompletedAt: '2026-12-04T06:05:00.000Z',
      tzOffsetMinutes: 330,
    };
    await completeOffline(lesson, body, d);
    expect(queued[0]).toMatchObject({ operation: 'session.complete', tz: 330 });
    expect(SyncSessionCompletePayload.safeParse(queued[0]?.payload).success).toBe(true);
  });
});
