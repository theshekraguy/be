/**
 * The ten types the server grades and the lesson can draw (`07 §3.2`, P50).
 *
 * A client-side list so this file does not import the engine's exercise
 * catalogue. It must still name the same types the server grades. T-028 added
 * the five typed types, in the same change as their renderers.
 */
export const SERVER_GRADED_TYPES = [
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
] as const;

export type ServerGradedType = (typeof SERVER_GRADED_TYPES)[number];

export function isServerGraded(type: string): type is ServerGradedType {
  return (SERVER_GRADED_TYPES as readonly string[]).includes(type);
}
