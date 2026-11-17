import { describe, expect, it } from 'vitest';
import { C } from '../../constants.js';
import { allowedReviewExerciseTypes, pickReviewExercise } from '../reviewExercise.js';

/** `02 §6.4`, locked as text so a quiet edit of the constant fails here. */
const LEARNING = [
  'mcq_image',
  'match_pairs',
  'mcq_audio',
  'type_translate_en',
  'fill_blank',
] as const;

const YOUNG = [...LEARNING, 'dictation', 'collocation_pick', 'speak_repeat'] as const;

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
    // `mcq_text` is not in the learning set, so it is not in the rotation.
    expect(pickReviewExercise(candidates, learning, 2)?.type).toBe('mcq_image');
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
      candidate('00000000-0000-4000-8000-00000000000b', 'tap_build'),
      candidate('00000000-0000-4000-8000-00000000000a', 'mcq_text'),
    ];
    // Neither type is in the learning set. Alphabetical type, then id.
    expect(pickReviewExercise(candidates, learning, 0)?.type).toBe('mcq_text');
    expect(pickReviewExercise(candidates, learning, 1)?.type).toBe('tap_build');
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
