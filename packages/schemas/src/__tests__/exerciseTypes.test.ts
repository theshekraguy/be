import { describe, expect, it } from 'vitest';
import {
  AUDIO_EXERCISE_TYPES,
  EXERCISE_TYPES,
  ExerciseType,
  MVP_EXERCISE_TYPES,
  PRODUCTION_EXERCISE_TYPES,
  SCORING_BY_TYPE,
  SPEAKING_EXERCISE_TYPES,
  isProductionType,
} from '../content/exerciseTypes.js';

describe('the exercise type catalogue', () => {
  it('holds exactly the 30 ids in 02 §5.2', () => {
    expect(EXERCISE_TYPES).toHaveLength(30);
    expect(new Set(EXERCISE_TYPES).size).toBe(30);
  });

  it('keeps all 30 even though v0.1 renders ten (20 §6.1)', () => {
    expect(MVP_EXERCISE_TYPES).toHaveLength(10);
    for (const t of MVP_EXERCISE_TYPES) expect(EXERCISE_TYPES).toContain(t);
  });

  it('assigns a scoring strategy to every single type', () => {
    // A missing entry here is an exercise that reaches the engine with no way to
    // be marked — so this is a completeness check, not a formality.
    for (const t of EXERCISE_TYPES) expect(SCORING_BY_TYPE[t], t).toBeDefined();
    expect(Object.keys(SCORING_BY_TYPE).sort()).toEqual([...EXERCISE_TYPES].sort());
  });

  it('never classifies a multiple choice as a production type (07 §2.2)', () => {
    // EASY is only awarded on production types. A fast tap on a 3-option MCQ is not
    // evidence of strong memory, and treating it as such inflates intervals.
    for (const t of [
      'mcq_text',
      'mcq_image',
      'mcq_audio',
      'match_pairs',
      'label_image',
      'collocation_pick',
    ] as const) {
      expect(isProductionType(t), t).toBe(false);
    }
  });

  it('classifies every typed, spoken and written type as production', () => {
    for (const t of PRODUCTION_EXERCISE_TYPES) expect(isProductionType(t), t).toBe(true);
    for (const t of SPEAKING_EXERCISE_TYPES) expect(isProductionType(t), t).toBe(true);
  });

  it('scores every speaking type through the pronunciation path', () => {
    for (const t of SPEAKING_EXERCISE_TYPES) {
      if (t === 'adda_turn') continue; // LLM-rubric, bounded (02 §5.2)
      expect(SCORING_BY_TYPE[t], t).toBe('pronunciation');
    }
  });

  it('excludes every v0.2-deferred type from the MVP ten', () => {
    // 20 §6.1 names what is NOT in v0.1. Speech and writing cost money per call.
    const mvp = new Set<string>(MVP_EXERCISE_TYPES);
    for (const t of SPEAKING_EXERCISE_TYPES) expect(mvp.has(t), t).toBe(false);
    for (const t of [
      'write_sentence',
      'write_paragraph',
      'write_essay',
      'mcq_image',
      'label_image',
    ] as const) {
      expect(mvp.has(t), t).toBe(false);
    }
  });

  it('keeps the audio set inside the catalogue', () => {
    for (const t of AUDIO_EXERCISE_TYPES) expect(EXERCISE_TYPES).toContain(t);
  });

  it('parses a known id and rejects an invented one', () => {
    expect(ExerciseType.parse('mcq_text')).toBe('mcq_text');
    expect(ExerciseType.safeParse('mcq_vibes').success).toBe(false);
  });
});
