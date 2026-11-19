import type { ServerGradedType } from '@boro/learning-engine';

/**
 * The exercise types the v0.1 app can RENDER — what lessons, due-card injection and the
 * Mistake Ledger retry may serve. The same ten the engine grades (`SERVER_GRADED_TYPES`).
 * T-028 added the five typed types, in the same change as their renderers.
 */
export const CLIENT_RENDERED_TYPES: readonly ServerGradedType[] = [
  'mcq_text',
  'mcq_audio',
  'match_pairs',
  'tap_build',
  'fill_blank',
  'type_translate_en',
  'dictation',
  'word_form',
  'error_correct',
  'mnemonic_recall',
];
