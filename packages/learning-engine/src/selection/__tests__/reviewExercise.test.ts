import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  C,
  INTRO_TYPES_RECOGNITION,
  REVIEW_TYPES_LEARNING,
  REVIEW_TYPES_MATURE,
  REVIEW_TYPES_YOUNG_EXTRA,
} from '../../constants.js';
import {
  allowedReviewExerciseTypes,
  isIntroExerciseType,
  pickIntroExercise,
  pickReviewExercise,
} from '../reviewExercise.js';

/** `02 §6.4`, locked as text so a quiet edit of the constant fails here. */
const LEARNING = [
  'mcq_image',
  'match_pairs',
  'mcq_audio',
  'type_translate_en',
  'fill_blank',
  'mcq_text',
  'tap_build',
  'mnemonic_recall',
] as const;

const YOUNG = [...LEARNING, 'dictation', 'collocation_pick', 'speak_repeat', 'word_form'] as const;

const MATURE = ['fill_blank', 'error_correct', 'write_sentence', 'speak_answer'] as const;

const candidate = (id: string, type: string) => ({ id, type, payload: id });

describe('allowedReviewExerciseTypes — 02 §6.4', () => {
  it('gives learning and relearning the gloss-on set, whatever the interval', () => {
    expect(C.srs.maturityDays).toBe(21);
    expect(allowedReviewExerciseTypes('learning', 0)).toEqual([...LEARNING]);
    // A long interval does not make a learning card mature. Maturity is `review`.
    expect(allowedReviewExerciseTypes('learning', 100)).toEqual([...LEARNING]);
    expect(allowedReviewExerciseTypes('relearning', 100)).toEqual([...LEARNING]);
  });

  it('adds the young-review types below the maturity interval and drops them at it', () => {
    expect(allowedReviewExerciseTypes('review', C.srs.maturityDays - 0.001)).toEqual([...YOUNG]);
    expect(allowedReviewExerciseTypes('review', 0)).toEqual([...YOUNG]);
    expect(allowedReviewExerciseTypes('review', C.srs.maturityDays)).toEqual([...MATURE]);
    expect(allowedReviewExerciseTypes('review', 400)).toEqual([...MATURE]);
  });

  it('offers nothing for new or suspended — neither is a review-queue state', () => {
    expect(allowedReviewExerciseTypes('new', 0)).toEqual([]);
    expect(allowedReviewExerciseTypes('suspended', 30)).toEqual([]);
  });

  it('uses only types named by the exercise-type enum in packages/schemas', () => {
    // Read the catalogue rather than importing `@boro/schemas`: this task adds
    // no dependency, and the engine stays free of one. The regex is the enum.
    const source = readFileSync(
      join(
        dirname(fileURLToPath(import.meta.url)),
        '../../../../schemas/src/content/exerciseTypes.ts',
      ),
      'utf8',
    );
    const body = /export const EXERCISE_TYPES = \[([\s\S]*?)\] as const;/.exec(source)?.[1];
    if (body === undefined) throw new Error('EXERCISE_TYPES not found in packages/schemas');
    const known = new Set([...body.matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]));
    expect(known.size).toBeGreaterThan(0);
    for (const type of [
      ...REVIEW_TYPES_LEARNING,
      ...REVIEW_TYPES_YOUNG_EXTRA,
      ...REVIEW_TYPES_MATURE,
    ]) {
      expect(known.has(type), type).toBe(true);
    }
  });
});

describe('pickReviewExercise', () => {
  const learning = [...LEARNING];

  it('orders allowed candidates by the type list, then id, and rotates on reps', () => {
    // `match_pairs` has the lesser id. Type order still puts `mcq_image` first.
    const candidates = [
      candidate('ffffffff-ffff-4000-8000-000000000002', 'match_pairs'),
      candidate('00000000-0000-4000-8000-000000000001', 'mcq_image'),
      candidate('00000000-0000-4000-8000-000000000003', 'mcq_text'),
    ];
    expect(pickReviewExercise(candidates, learning, 0)?.type).toBe('mcq_image');
    expect(pickReviewExercise(candidates, learning, 1)?.type).toBe('match_pairs');
    // `mcq_text` is in the learning set (CQ6), after the five earlier types.
    expect(pickReviewExercise(candidates, learning, 2)?.type).toBe('mcq_text');
    expect(pickReviewExercise(candidates, learning, 3)?.type).toBe('mcq_image');
  });

  it('breaks a tie inside one type by id', () => {
    const candidates = [
      candidate('00000000-0000-4000-8000-00000000000b', 'fill_blank'),
      candidate('00000000-0000-4000-8000-00000000000a', 'fill_blank'),
    ];
    expect(pickReviewExercise(candidates, learning, 0)?.id).toBe(
      '00000000-0000-4000-8000-00000000000a',
    );
    expect(pickReviewExercise(candidates, learning, 1)?.id).toBe(
      '00000000-0000-4000-8000-00000000000b',
    );
  });

  it('falls back to any live candidate when none of the allowed types exist', () => {
    const candidates = [
      candidate('00000000-0000-4000-8000-00000000000b', 'write_sentence'),
      candidate('00000000-0000-4000-8000-00000000000a', 'error_correct'),
    ];
    // Neither type is in the learning set. Alphabetical type, then id.
    expect(pickReviewExercise(candidates, learning, 0)?.type).toBe('error_correct');
    expect(pickReviewExercise(candidates, learning, 1)?.type).toBe('write_sentence');
  });

  it('returns null when there is no candidate, or the card is not reviewable here', () => {
    expect(pickReviewExercise([], learning, 0)).toBeNull();
    expect(pickReviewExercise([candidate('a', 'mcq_text')], [], 0)).toBeNull();
  });

  it('treats two identical candidates as equal', () => {
    const same = candidate('00000000-0000-4000-8000-00000000000a', 'fill_blank');
    expect(pickReviewExercise([same, { ...same }], learning, 0)?.id).toBe(same.id);
  });
});

describe('pickIntroExercise — 07 §2.3, P114', () => {
  it('picks recognition types only, in the documented order, then by id', () => {
    const candidates = [
      candidate('00000000-0000-4000-8000-000000000003', 'match_pairs'),
      candidate('00000000-0000-4000-8000-000000000002', 'mcq_text'),
      candidate('00000000-0000-4000-8000-000000000001', 'fill_blank'),
    ];
    expect(pickIntroExercise(candidates)?.type).toBe('mcq_text');
    expect(pickIntroExercise(candidates.slice(0, 1))?.type).toBe('match_pairs');
  });

  it('never falls back to a production item on a word the learner has not met', () => {
    const candidates = [
      candidate('00000000-0000-4000-8000-000000000001', 'type_translate_en'),
      candidate('00000000-0000-4000-8000-000000000002', 'fill_blank'),
    ];
    expect(pickIntroExercise(candidates)).toBeNull();
    expect(pickIntroExercise([])).toBeNull();
  });

  it('names exactly the recognition types as intro types', () => {
    for (const type of INTRO_TYPES_RECOGNITION) expect(isIntroExerciseType(type)).toBe(true);
    for (const type of ['fill_blank', 'type_translate_en', 'dictation', 'write_sentence']) {
      expect(isIntroExerciseType(type)).toBe(false);
    }
  });
});
