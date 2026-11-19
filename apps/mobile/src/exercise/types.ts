/**
 * The five types the server grades (`07 §3.2`, P50).
 *
 * A client-side list so this file does not import the engine's exercise
 * catalogue. It must still name the same types the server grades. T-028 extends it.
 */
export const SERVER_GRADED_TYPES = [
  'mcq_text',
  'mcq_audio',
  'match_pairs',
  'tap_build',
  'fill_blank',
] as const;

export type ServerGradedType = (typeof SERVER_GRADED_TYPES)[number];

export function isServerGraded(type: string): type is ServerGradedType {
  return (SERVER_GRADED_TYPES as readonly string[]).includes(type);
}
