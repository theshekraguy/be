/**
 * A lesson played from a downloaded pack with the radio off — I2, `03 PA-6`,
 * `05 §8.2`–`§8.3`, P105. Pure: the screen supplies the pack, the ids and the clock.
 *
 * The server stays authoritative (I8). Grading here is the SAME engine function the
 * server runs (`gradeAnswer`, CLAUDE.md §3.2), so the learner sees the verdict the
 * server will reach; but nothing earned is computed or shown as final. Every step is
 * queued for `POST /v1/sync/batch`, and the server replays it: the session
 * (`session.create`, AQ31 (8)), each answer, and the completion.
 */
import { expectedOf, expectedPairsOf, gradeAnswer } from '@boro/learning-engine';
import type {
  HeartsState,
  LessonPackContent,
  LessonPackItem,
  QueueItem,
  SubmitAnswerRequest,
  SubmitAnswerResponse,
} from '@boro/schemas';

export interface OfflineLesson {
  readonly sessionId: string;
  readonly lessonId: string;
  readonly lessonVersionId: string;
  /** The session's queue, in the shape the online session returns. */
  readonly items: readonly QueueItem[];
  /** What the server will check against its snapshot: these ids, in this order. */
  readonly itemIds: readonly string[];
  readonly keys: ReadonlyMap<string, LessonPackItem>;
}

/**
 * Hearts while offline (P105, AQ32): the device does not know the learner's count, so
 * an offline lesson shows none and never stops for hearts. The server still spends
 * them when the answers sync; whether it may refuse them then is AQ32, escalated.
 */
// TODO(spec): AQ32 — hearts for an offline lesson are the founder's call.
export const OFFLINE_HEARTS: HeartsState = {
  hearts: null,
  max: 5,
  nextRefillAt: null,
  enabled: false,
};

/** The lesson from the first pack that holds it, or null if none does. */
export function offlineLessonFrom(
  pack: LessonPackContent,
  lessonId: string,
  sessionId: string,
): OfflineLesson | null {
  const lesson = pack.lessons.find((l) => l.lessonId === lessonId);
  if (lesson === undefined || lesson.items.length === 0) return null;
  // The pack keeps the snapshot's order; the server checks exactly that order.
  const items: QueueItem[] = lesson.items.map((item, position) => ({
    itemId: item.itemId,
    exercise: item.exercise,
    source: 'new',
    srsCardId: null,
    position,
  }));
  return {
    sessionId,
    lessonId,
    lessonVersionId: lesson.lessonVersionId,
    items,
    itemIds: lesson.items.map((i) => i.itemId),
    keys: new Map(lesson.items.map((i) => [i.itemId, i])),
  };
}

/**
 * Grades one answer on the device. Null for an item not in this lesson or a type
 * the engine does not grade: the screen then treats the lesson as unplayable
 * offline rather than guess.
 */
export function gradeOffline(
  lesson: OfflineLesson,
  body: SubmitAnswerRequest,
): SubmitAnswerResponse | null {
  const item = lesson.keys.get(body.itemId);
  if (item === undefined) return null;
  const chips = item.exercise.type === 'fill_blank' ? item.exercise.chips : undefined;
  const result = gradeAnswer(
    { type: item.exercise.type, ...(chips !== undefined ? { chips } : {}) },
    body.answer,
    item.answerKey,
  );
  if (result === null) return null;
  // `05 §4.4`: the answer is revealed only once the item can no longer be earned.
  const pairs = result.ok ? undefined : expectedPairsOf(item.answerKey);
  return {
    correct: result.ok,
    matchKind: result.kind,
    ...(result.ok ? {} : { expected: revealed(expectedOf(item.answerKey)) }),
    ...(pairs !== undefined ? { expectedPairs: { ...pairs } } : {}),
    // Explanations, combo, SRS and tier are the server's to decide on replay.
    explanationId: null,
    autoOpenExplanation: false,
    hearts: OFFLINE_HEARTS,
    comboMultiplier: 1,
    srsUpdate: null,
    tierShift: 0,
  };
}

function revealed(expected: string | readonly string[]): string | string[] {
  return typeof expected === 'string' ? expected : [...expected];
}
