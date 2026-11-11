import { describe, expect, it } from 'vitest';
import { Exercise, ExerciseAnswerKey } from '../content/exercise.js';
import { Lesson } from '../content/lesson.js';
import { EXERCISE_TYPES } from '../content/exerciseTypes.js';

const UUID = '018f3a2b-7c1e-7a9d-8f4b-2c3d4e5f6a7b';
const prompt = { bn: 'সঠিক উত্তর বেছে নাও', en: 'Choose the correct answer' };

function mcq(overrides: Record<string, unknown> = {}) {
  return {
    id: UUID,
    type: 'mcq_text',
    skillKey: 'vocabulary',
    prompt,
    options: [
      { id: 'a', text: 'price' },
      { id: 'b', text: 'prize' },
      { id: 'c', text: 'praise' },
    ],
    ...overrides,
  };
}

describe('the exercise union', () => {
  it('narrows on `type`', () => {
    const parsed = Exercise.parse(mcq());
    expect(parsed.type).toBe('mcq_text');
    if (parsed.type === 'mcq_text') expect(parsed.options).toHaveLength(3);
  });

  it('covers every id in the catalogue', () => {
    // A type in the enum with no payload schema is unrenderable; a payload schema
    // with no enum entry is unreachable. Both are defects (CLAUDE.md §3.5).
    const covered = new Set(Exercise.options.map((o) => o.shape.type.value));
    expect([...covered].sort()).toEqual([...EXERCISE_TYPES].sort());
  });

  it('rejects an unknown type outright', () => {
    expect(Exercise.safeParse(mcq({ type: 'mcq_vibes' })).success).toBe(false);
  });

  it('holds multiple choice to 3 or 4 options (02 §5.2)', () => {
    expect(
      Exercise.safeParse(
        mcq({
          options: [
            { id: 'a', text: 'x' },
            { id: 'b', text: 'y' },
          ],
        }),
      ).success,
    ).toBe(false);
    expect(
      Exercise.safeParse(
        mcq({ options: Array.from({ length: 5 }, (_, i) => ({ id: String(i), text: 'x' })) }),
      ).success,
    ).toBe(false);
  });

  it('requires a gap marker in a fill_blank template', () => {
    const base = { id: UUID, type: 'fill_blank', skillKey: 'grammar', prompt };
    expect(Exercise.safeParse({ ...base, template: 'I ___ to the bazaar.' }).success).toBe(true);
    expect(Exercise.safeParse({ ...base, template: 'I went to the bazaar.' }).success).toBe(false);
  });

  it('requires both languages in every prompt (I1)', () => {
    expect(Exercise.safeParse(mcq({ prompt: { en: 'Choose one' } })).success).toBe(false);
  });

  it('never puts the answer in the learner-facing payload', () => {
    // The whole reason ExerciseAnswerKey is a separate schema: a leaked key is
    // invisible in testing and fatal in production.
    for (const variant of Exercise.options) {
      const keys = Object.keys(variant.shape);
      expect(keys, variant.shape.type.value).not.toContain('correct');
      expect(keys, variant.shape.type.value).not.toContain('answerKey');
      expect(keys, variant.shape.type.value).not.toContain('alternates');
    }
  });

  it('keeps a low-quality audio variant available rather than droppable', () => {
    // 07 §5.3: in lite/data-saver, audio items use the cached low-quality variant —
    // never skipped, because that would silently remove a skill.
    const parsed = Exercise.parse({
      id: UUID,
      type: 'mcq_audio',
      skillKey: 'listening',
      prompt,
      audio: {
        assetId: UUID,
        url: 'https://cdn.example/a.m4a',
        lowQualityUrl: 'https://cdn.example/a-lo.m4a',
      },
      options: [
        { id: 'a', text: 'x' },
        { id: 'b', text: 'y' },
        { id: 'c', text: 'z' },
      ],
    });
    if (parsed.type === 'mcq_audio') expect(parsed.audio.lowQualityUrl).toBeTruthy();
  });

  it('bounds tap_build tiles so a sentence stays buildable on a 360 dp screen', () => {
    const base = { id: UUID, type: 'tap_build', skillKey: 'grammar', prompt };
    const tiles = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: String(i), text: 'w' }));
    expect(Exercise.safeParse({ ...base, tiles: tiles(14) }).success).toBe(true);
    expect(Exercise.safeParse({ ...base, tiles: tiles(15) }).success).toBe(false);
  });
});

describe('the answer key', () => {
  it('defaults alternates to empty rather than undefined', () => {
    const key = ExerciseAnswerKey.parse({ exerciseId: UUID, type: 'mcq_text', correct: 'a' });
    expect(key.alternates).toEqual([]);
  });

  it('accepts an ordered sequence for tap_build, with alternate orders', () => {
    const key = ExerciseAnswerKey.parse({
      exerciseId: UUID,
      type: 'tap_build',
      correct: ['t1', 't2', 't3'],
      alternates: [['t1', 't3', 't2']],
    });
    expect(key.correct).toEqual(['t1', 't2', 't3']);
  });

  it('carries the error span for error_correct', () => {
    const key = ExerciseAnswerKey.parse({
      exerciseId: UUID,
      type: 'error_correct',
      correct: 'I have been living here since 2020.',
      span: { start: 7, end: 19 },
    });
    expect(key.span).toEqual({ start: 7, end: 19 });
  });
});

describe('the lesson payload', () => {
  const exercises = Array.from({ length: 14 }, (_, i) => mcq({ id: UUID, slug: `ex_${i}` }));
  const lesson = {
    id: UUID,
    slug: 'lsn_bgn_u04_l02',
    unitId: UUID,
    ordinal: 2,
    title: { en: 'At the bazaar', bn: 'বাজারে' },
    band: 'beginner',
    cefr: 'A1',
    estimatedMinutes: 6,
    objectives: [{ bn: 'দাম জিজ্ঞাসা করতে পারবে', en: 'Ask the price of something' }],
    teachesSkills: [UUID],
    teachesWords: [UUID],
    newItemRatio: 0.7,
    exercises,
    stageGates: { heartsEnabled: true, passThreshold: 0 },
    version: 3,
    status: 'live',
  };

  it('parses the canonical structure from 02 §5.1', () => {
    expect(Lesson.safeParse(lesson).success).toBe(true);
  });

  it('holds the item count to 12..18', () => {
    // Below 12 the session feels trivial; above 18 completion rate drops (02 §5.1).
    expect(Lesson.safeParse({ ...lesson, exercises: exercises.slice(0, 11) }).success).toBe(false);
    expect(
      Lesson.safeParse({ ...lesson, exercises: [...exercises, ...exercises].slice(0, 19) }).success,
    ).toBe(false);
  });

  it('refuses any pass threshold but zero — lessons never fail', () => {
    expect(
      Lesson.safeParse({ ...lesson, stageGates: { heartsEnabled: true, passThreshold: 0.7 } })
        .success,
    ).toBe(false);
  });

  it('keeps newItemRatio a proportion', () => {
    expect(Lesson.safeParse({ ...lesson, newItemRatio: 1.4 }).success).toBe(false);
  });
});
