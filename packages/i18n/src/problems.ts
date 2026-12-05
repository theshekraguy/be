import type { ProblemCode } from '@boro/schemas';
import type { BnKey } from './locales/bn.js';

/**
 * The client half of I1's contract.
 *
 * The server returns a stable machine `code` and never prose (`05 §4.3`). This is
 * where a code becomes something a learner reads — in Bangla, in the voice `01 §9`
 * sets, with "what happened + what to do next" rather than a bare code.
 *
 * Only codes a LEARNER can encounter are mapped. The rest are developer-facing
 * (`IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY` means a client bug, not something to
 * explain to a learner) and resolve to the generic message, which still satisfies
 * `01 §9` because it says what to do next. A test asserts every code in the enum
 * resolves to a real key, so adding a code to `@boro/schemas` cannot leave a learner
 * looking at a blank string.
 */
const LEARNER_FACING: Partial<Record<ProblemCode, BnKey>> = {
  // network and session
  SERVICE_UNAVAILABLE: 'error.offline',
  RATE_LIMITED: 'error.rateLimited',
  TOKEN_EXPIRED: 'error.sessionExpired',
  TOKEN_REUSED: 'error.sessionExpired',
  UNAUTHENTICATED: 'error.sessionExpired',

  // auth
  CREDENTIALS_INVALID: 'error.credentialsInvalid',
  EMAIL_ALREADY_REGISTERED: 'error.emailAlreadyRegistered',

  // the lesson loop
  LESSON_LOCKED: 'error.lessonLocked',
  SESSION_INCOMPLETE: 'error.sessionIncomplete',
  QUEST_NOT_COMPLETE: 'error.questNotComplete',
  OUT_OF_HEARTS: 'error.outOfHearts',
  MISTAKE_NOT_FOUND: 'error.mistakeNotFound',
  NEW_CARD_LIMIT_REACHED: 'error.newCardLimit',
  MY_WORD_INVALID: 'error.myWordInvalid',

  // the pearl shop (T-037). `COSMETIC_NOT_FOUND` is a client bug: generic.
  INSUFFICIENT_PEARLS: 'error.insufficientPearls',
  COSMETIC_ALREADY_OWNED: 'error.cosmeticAlreadyOwned',

  // `20 §4`: a failed speech or writing score never costs a heart and never blocks.
  AD_REWARD_UNVERIFIED: 'error.generic',

  // entitlements — `08 §6`. Offline download is the first feature behind one (AQ32).
  ENTITLEMENT_REQUIRED: 'error.entitlementRequired',

  // the forest
  GP_DAILY_CAP_REACHED: 'forest.gpCapped',

  // streaks — `03 GM-4`, and I4: a closed window is stated plainly, not mourned.
  STREAK_REPAIR_WINDOW_CLOSED: 'error.generic',
};

/**
 * The i18n key for a problem code. Always returns a key that exists.
 *
 * `01 §9` forbids showing a raw error code to a learner, so there is no path here
 * that returns the code itself.
 */
export function problemCodeKey(code: ProblemCode): BnKey {
  return LEARNER_FACING[code] ?? 'error.generic';
}

/** Whether a code has copy written specifically for it, for tests and for triage. */
export function hasSpecificCopy(code: ProblemCode): boolean {
  return LEARNER_FACING[code] !== undefined;
}
