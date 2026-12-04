import { z } from 'zod';
import { IsoDateTime, LocalisedText, SkillKey, Uuid } from '../common/primitives.js';
import { ExerciseType } from './exerciseTypes.js';

/**
 * Exercise payloads — one schema per `type` in `02 §5.2`, joined by a discriminated
 * union so a client can switch on `type` and get a narrowed payload for free.
 *
 * The answer key is NOT in the payload a learner's device receives. It lives in
 * `ExerciseAnswerKey` and stays server-side (and inside a downloaded offline pack,
 * where `05 §8.4` accepts the exposure in exchange for offline play).
 */

/** A media reference. The URL is minted by the API; clients never construct one. */
export const MediaRef = z.object({
  assetId: Uuid,
  url: z.url(),
  durationMs: z.number().int().positive().optional(),
  /** Low-quality variant for data-saver and `lite` mode. Never omitted for audio —
   *  `07 §5.3` forbids silently dropping an audio item. */
  lowQualityUrl: z.url().optional(),
});

const Option = z.object({
  id: z.string().min(1),
  /** Exactly one of these is set, depending on the type. */
  text: z.string().optional(),
  textBn: z.string().optional(),
  audio: MediaRef.optional(),
  image: MediaRef.optional(),
});

/** Fields every exercise carries, whatever its type. */
const base = {
  id: Uuid,
  /** Stable authoring id, e.g. `ex_bgn_u04_l02_07`. Used by the content pipeline. */
  slug: z.string().min(1).optional(),
  skillKey: SkillKey,
  /** `07 §4.1`: 2PL difficulty. Uncalibrated at launch (`20 §6.2`) — a guess until
   *  ~200 responses exist per item, which is why v0.1 placement is not adaptive. */
  irtDifficulty: z.number().min(-4).max(4).optional(),
  irtDiscrimination: z.number().min(0).max(3).optional(),
  /** Response-time thresholds are derived from THIS item's own distribution, never
   *  from a global constant — a typing exercise is legitimately slower than a tap
   *  (`07 §2.2`). Refreshed nightly. */
  medianElapsedMs: z.number().int().positive().optional(),
  /** `02 §5.1`: tiered variants let the selector pick the tier closest to b*. */
  tier: z.number().int().min(1).max(3).optional(),
  targetPhoneme: z.string().optional(),
  wordSenseId: Uuid.optional(),
  /** The "বুঝিয়ে দাও" explanation this item's errors surface (`02 §5.3`). */
  explanationId: Uuid.optional(),
};

/** Instruction text is always bilingual (I1). */
const prompt = { prompt: LocalisedText };

export const McqTextExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('mcq_text'),
  options: z.array(Option).min(3).max(4),
});
export const McqImageExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('mcq_image'),
  options: z.array(Option).min(3).max(4),
});
export const McqAudioExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('mcq_audio'),
  audio: MediaRef,
  options: z.array(Option).min(3).max(4),
});

export const MatchPairsExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('match_pairs'),
  left: z.array(Option).min(3).max(6),
  right: z.array(Option).min(3).max(6),
});

export const TapBuildExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('tap_build'),
  /** Tiles include distractors; the answer key names the correct sequence. */
  tiles: z
    .array(z.object({ id: z.string().min(1), text: z.string().min(1) }))
    .min(2)
    .max(14),
  sourceText: z.string().optional(),
});

export const TypeTranslateEnExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('type_translate_en'),
  sourceBn: z.string().min(1),
});
export const TypeTranslateBnExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('type_translate_bn'),
  sourceEn: z.string().min(1),
});

export const DictationExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('dictation'),
  audio: MediaRef,
  maxReplays: z.number().int().min(1).max(5).default(3),
});

/**
 * Characters in the expected answer of a TYPED gap, so the gap is drawn about that
 * wide and the sentence does not re-wrap as the learner types (`24 §5` P112). The
 * server adds it when it serves the exercise; it is never authored, and a chip gap
 * does not get it. It tells the learner the answer's length: the founder's call
 * (2026-12-04). Additive and optional, so an older client ignores it.
 */
const GapLength = z.number().int().positive().max(200).optional();

export const FillBlankExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('fill_blank'),
  /** The sentence with a single `___` marking the gap. */
  template: z.string().min(1).includes('___'),
  /** Present when the gap is answered by tapping rather than typing. */
  chips: z
    .array(z.object({ id: z.string().min(1), text: z.string().min(1) }))
    .min(2)
    .max(6)
    .optional(),
  gapLength: GapLength,
});

export const FillBlankMultiExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('fill_blank_multi'),
  template: z.string().min(1),
  gapCount: z.number().int().min(2).max(8),
});

export const WordFormExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('word_form'),
  template: z.string().min(1).includes('___'),
  /** The lemma shown in brackets, e.g. "(go)". */
  lemma: z.string().min(1),
  gapLength: GapLength,
});

export const ErrorCorrectExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('error_correct'),
  /** A sentence carrying a BD-English error from the `13 §5` corpus. */
  sentence: z.string().min(1),
  /** The error-pattern row this item drills, so the Mistake Ledger can group by it. */
  errorPatternId: Uuid.optional(),
});

export const SentenceTransformExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('sentence_transform'),
  sentence: z.string().min(1),
  transform: z.enum([
    'active_to_passive',
    'passive_to_active',
    'direct_to_indirect',
    'indirect_to_direct',
    'affirmative_to_negative',
    'statement_to_question',
    'tense_change',
  ]),
});

export const OrderParagraphExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('order_paragraph'),
  sentences: z
    .array(z.object({ id: z.string().min(1), text: z.string().min(1) }))
    .min(3)
    .max(8),
});

const speakBase = {
  ...base,
  ...prompt,
  referenceText: z.string().min(1),
  referenceAudio: MediaRef.optional(),
  maxDurationMs: z.number().int().positive(),
};
export const SpeakRepeatExercise = z.object({ ...speakBase, type: z.literal('speak_repeat') });
export const SpeakMinimalPairExercise = z.object({
  ...speakBase,
  type: z.literal('speak_minimal_pair'),
  pair: z.tuple([z.string().min(1), z.string().min(1)]),
  targetIndex: z.number().int().min(0).max(1),
});
export const SpeakAnswerExercise = z.object({
  ...speakBase,
  type: z.literal('speak_answer'),
  question: LocalisedText,
});
export const SpeakDescribeExercise = z.object({
  ...speakBase,
  type: z.literal('speak_describe'),
  image: MediaRef,
});
export const SpeakMonologueExercise = z.object({
  ...speakBase,
  type: z.literal('speak_monologue'),
  cueCard: LocalisedText,
  prepSeconds: z.number().int().min(0).max(120),
});
export const ShadowExercise = z.object({
  ...speakBase,
  type: z.literal('shadow'),
  audio: MediaRef,
});

const writeBase = {
  ...base,
  ...prompt,
  minWords: z.number().int().positive(),
  maxWords: z.number().int().positive(),
  rubricId: Uuid.optional(),
};
export const WriteSentenceExercise = z.object({ ...writeBase, type: z.literal('write_sentence') });
export const WriteParagraphExercise = z.object({
  ...writeBase,
  type: z.literal('write_paragraph'),
});
export const WriteEssayExercise = z.object({
  ...writeBase,
  type: z.literal('write_essay'),
  taskType: z.enum(['task1', 'task2', 'general']).optional(),
});

const SubQuestion = z.object({
  id: z.string().min(1),
  prompt: LocalisedText,
  kind: z.enum(['mcq', 'short_text', 'true_false_ng']),
  options: z.array(Option).optional(),
});

export const ReadPassageQExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('read_passage_q'),
  passageId: Uuid,
  questions: z.array(SubQuestion).min(1).max(10),
});
export const ListenTrackQExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('listen_track_q'),
  audio: MediaRef,
  questions: z.array(SubQuestion).min(1).max(10),
});
export const StoryTapExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('story_tap'),
  storyId: Uuid,
  lineIndex: z.number().int().min(0),
  questions: z.array(SubQuestion).max(3),
});

export const LabelImageExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('label_image'),
  image: MediaRef,
  hotspots: z
    .array(
      z.object({ id: z.string().min(1), x: z.number().min(0).max(1), y: z.number().min(0).max(1) }),
    )
    .min(2)
    .max(8),
  labels: z
    .array(z.object({ id: z.string().min(1), text: z.string().min(1) }))
    .min(2)
    .max(8),
});

export const MnemonicRecallExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('mnemonic_recall'),
  /** The authored Bangla keyword mnemonic (D12 — never generated at runtime). */
  mnemonicId: Uuid,
  mnemonicText: z.string().min(1),
});

export const CollocationPickExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('collocation_pick'),
  stem: z.string().min(1),
  options: z.array(Option).min(3).max(4),
});
export const AddaTurnExercise = z.object({
  ...base,
  ...prompt,
  type: z.literal('adda_turn'),
  scenarioId: Uuid,
  turnIndex: z.number().int().min(0),
  inputMode: z.enum(['mic', 'keyboard']),
});

export const Exercise = z.discriminatedUnion('type', [
  McqTextExercise,
  McqImageExercise,
  McqAudioExercise,
  MatchPairsExercise,
  TapBuildExercise,
  TypeTranslateEnExercise,
  TypeTranslateBnExercise,
  DictationExercise,
  FillBlankExercise,
  FillBlankMultiExercise,
  WordFormExercise,
  ErrorCorrectExercise,
  SentenceTransformExercise,
  OrderParagraphExercise,
  SpeakRepeatExercise,
  SpeakMinimalPairExercise,
  SpeakAnswerExercise,
  SpeakDescribeExercise,
  SpeakMonologueExercise,
  ShadowExercise,
  WriteSentenceExercise,
  WriteParagraphExercise,
  WriteEssayExercise,
  ReadPassageQExercise,
  ListenTrackQExercise,
  StoryTapExercise,
  LabelImageExercise,
  MnemonicRecallExercise,
  CollocationPickExercise,
  AddaTurnExercise,
]);
export type Exercise = z.infer<typeof Exercise>;

/**
 * The answer key. Kept apart from the payload so the learner-facing DTO cannot
 * accidentally carry it — a mistake that is invisible in testing and fatal in
 * production.
 */
export const ExerciseAnswerKey = z.object({
  exerciseId: Uuid,
  type: ExerciseType,
  /** Option ids, token sequence, or text, depending on the scoring strategy. */
  correct: z.union([z.string(), z.array(z.string())]),
  /** Accepted variants. `07 §3.2`: `tap_build` allows up to 3 alternate orders. */
  alternates: z
    .array(z.union([z.string(), z.array(z.string())]))
    .max(16)
    .default([]),
  /** `error_correct`: the character span of the mistake. */
  span: z.object({ start: z.number().int().min(0), end: z.number().int().min(0) }).optional(),
  /** `match_pairs`, `label_image`: left id -> right id. */
  pairs: z.record(z.string(), z.string()).optional(),
  /** `fill_blank_multi`, `read_passage_q`, …: per-part keys. */
  parts: z.record(z.string(), z.union([z.string(), z.array(z.string())])).optional(),
});
export type ExerciseAnswerKey = z.infer<typeof ExerciseAnswerKey>;

export const ExerciseStatus = z.enum(['draft', 'in_review', 'live', 'retired']);

export const ExerciseRecord = z.object({
  exercise: Exercise,
  answerKey: ExerciseAnswerKey,
  status: ExerciseStatus,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type ExerciseRecord = z.infer<typeof ExerciseRecord>;
