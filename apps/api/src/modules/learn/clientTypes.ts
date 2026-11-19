import type { ServerGradedType } from '@boro/learning-engine';

/**
 * The exercise types the v0.1 app can RENDER — what lessons, due-card injection and the
 * Mistake Ledger retry may serve. The engine grades more (`SERVER_GRADED_TYPES`), but an
 * item the app cannot draw would stall a lesson on the phone, so serving waits for the
 * component. The mobile side of T-028 extends this list in the same PR as its renderers.
 */
export const CLIENT_RENDERED_TYPES: readonly ServerGradedType[] = [
  'mcq_text',
  'mcq_audio',
  'match_pairs',
  'tap_build',
  'fill_blank',
];
