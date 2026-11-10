import { z } from 'zod';

/**
 * The exercise type catalogue — `02 §5.2`, all 30 ids.
 *
 * CLAUDE.md §3.5: this enum, the DB CHECK constraint on `exercises.type`, and the
 * table in `02 §5.2` are three sources of truth that move together or not at all.
 * Adding a type to one without the others is a defect.
 *
 * `20 §6.1` authors and renders only ten of these in v0.1, but all 30 ids stay here:
 * adding a type later is then content plus one component, not a migration.
 */
export const EXERCISE_TYPES = [
  'mcq_text',
  'mcq_image',
  'mcq_audio',
  'match_pairs',
  'tap_build',
  'type_translate_en',
  'type_translate_bn',
  'dictation',
  'fill_blank',
  'fill_blank_multi',
  'word_form',
  'error_correct',
  'sentence_transform',
  'order_paragraph',
  'speak_repeat',
  'speak_minimal_pair',
  'speak_answer',
  'speak_describe',
  'speak_monologue',
  'write_sentence',
  'write_paragraph',
  'write_essay',
  'read_passage_q',
  'listen_track_q',
  'story_tap',
  'shadow',
  'label_image',
  'mnemonic_recall',
  'collocation_pick',
  'adda_turn',
] as const;

export const ExerciseType = z.enum(EXERCISE_TYPES);
export type ExerciseType = z.infer<typeof ExerciseType>;

/**
 * The ten types v0.1 authors and renders (`20 §6.1`). Chosen for zero external API
 * cost, no image assets, high pedagogical value, and generatability from a word record.
 */
export const MVP_EXERCISE_TYPES = [
  'mcq_text',
  'mcq_audio',
  'match_pairs',
  'tap_build',
  'type_translate_en',
  'fill_blank',
  'word_form',
  'dictation',
  'error_correct',
  'mnemonic_recall',
] as const;

export const MvpExerciseType = z.enum(MVP_EXERCISE_TYPES);
export type MvpExerciseType = z.infer<typeof MvpExerciseType>;

/**
 * Production types produce language rather than recognise it. `07 §2.2`: FSRS `EASY`
 * is only ever awarded on a production type — a fast tap on a 3-option multiple
 * choice is not evidence of strong memory, and treating it as such inflates
 * intervals and wrecks retention.
 */
export const PRODUCTION_EXERCISE_TYPES = [
  'type_translate_en',
  'type_translate_bn',
  'dictation',
  'fill_blank',
  'fill_blank_multi',
  'word_form',
  'error_correct',
  'sentence_transform',
  'mnemonic_recall',
  'speak_repeat',
  'speak_minimal_pair',
  'speak_answer',
  'speak_describe',
  'speak_monologue',
  'write_sentence',
  'write_paragraph',
  'write_essay',
  'adda_turn',
  'shadow',
] as const satisfies readonly ExerciseType[];

export function isProductionType(t: ExerciseType): boolean {
  return (PRODUCTION_EXERCISE_TYPES as readonly string[]).includes(t);
}

/** Types needing the microphone. All deferred to v0.2 (`20 §4`). */
export const SPEAKING_EXERCISE_TYPES = [
  'speak_repeat',
  'speak_minimal_pair',
  'speak_answer',
  'speak_describe',
  'speak_monologue',
  'shadow',
  'adda_turn',
] as const satisfies readonly ExerciseType[];

/** Types needing audio playback. `07 §5.3`: at least one per six items. */
export const AUDIO_EXERCISE_TYPES = [
  'mcq_audio',
  'dictation',
  'listen_track_q',
  'shadow',
  'story_tap',
] as const satisfies readonly ExerciseType[];

/** Scoring strategy per type — `07 §3.2`. The engine switches on this, not on `type`. */
export const ScoringStrategy = z.enum([
  /** Exact id match: `mcq_*`, `match_pairs`, `label_image`, `collocation_pick`. */
  'exact_id',
  /** Normalised exact against `correct` union `alternates`. */
  'normalised_exact',
  /** Ordered token sequence, with up to 3 alternate orders allowed. */
  'token_sequence',
  /** Normalised Levenshtein >= 0.85 against the alternates list. */
  'fuzzy_en',
  /** Fuzzy with Bangla equivalence classes and Avro transliteration (`07 §3.4`). */
  'fuzzy_bn',
  /** Span overlap >= 60% AND the corrected text fuzzy-matches. */
  'span_and_text',
  /** Normalised exact plus an optional rule check (e.g. passive voice detected). */
  'rule_checked',
  /** Longest common subsequence over n, for partial credit. */
  'sequence_lcs',
  /** Per-gap or per-question, each scored independently. */
  'per_part',
  /** Pronunciation API. Stub returns `unscored` in v0.1 (`20 §4`). */
  'pronunciation',
  /** Rubric, deterministic pass 1 then optional LLM pass 2 (`07 §7.1`). */
  'rubric',
]);
export type ScoringStrategy = z.infer<typeof ScoringStrategy>;

export const SCORING_BY_TYPE: Record<ExerciseType, ScoringStrategy> = {
  mcq_text: 'exact_id',
  mcq_image: 'exact_id',
  mcq_audio: 'exact_id',
  match_pairs: 'exact_id',
  label_image: 'exact_id',
  collocation_pick: 'exact_id',
  tap_build: 'token_sequence',
  type_translate_en: 'fuzzy_en',
  type_translate_bn: 'fuzzy_bn',
  dictation: 'fuzzy_en',
  mnemonic_recall: 'fuzzy_en',
  fill_blank: 'normalised_exact',
  word_form: 'normalised_exact',
  fill_blank_multi: 'per_part',
  read_passage_q: 'per_part',
  listen_track_q: 'per_part',
  story_tap: 'per_part',
  error_correct: 'span_and_text',
  sentence_transform: 'rule_checked',
  order_paragraph: 'sequence_lcs',
  speak_repeat: 'pronunciation',
  speak_minimal_pair: 'pronunciation',
  speak_answer: 'pronunciation',
  speak_describe: 'pronunciation',
  speak_monologue: 'pronunciation',
  shadow: 'pronunciation',
  write_sentence: 'rubric',
  write_paragraph: 'rubric',
  write_essay: 'rubric',
  adda_turn: 'rubric',
};
