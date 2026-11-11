import { C } from '../constants.js';

/**
 * Hearts — `07 §9.4` and `02 §5.4`. Deliberately gentler than Duolingo's.
 *
 * The design rule that matters: a heart is lost only on the SECOND wrong attempt at
 * the same item, because first mistakes are learning, not failure.
 */

export interface HeartsState {
  readonly hearts: number;
  readonly lastRefillAtMs: number;
  /** Super, or a rewarded-ad grant. `null` when not unlimited. */
  readonly unlimitedUntilMs: number | null;
}

export interface HeartsContext {
  /** Hearts are disabled for the first 3 days of a new account (`02 §5.4`). */
  readonly accountAgeDays: number;
  /** Disabled in Review, Reading, Writing and Speaking labs, and in exams. */
  readonly surface: 'lesson' | 'checkpoint' | 'review' | 'lab' | 'exam' | 'tournament';
}

const UNLIMITED = null;

/** `null` means unlimited. Not `Infinity`: it does not survive JSON. */
export function currentHearts(st: HeartsState, nowMs: number): number | null {
  if (st.unlimitedUntilMs !== null && st.unlimitedUntilMs > nowMs) return UNLIMITED;
  const elapsed = Math.max(0, nowMs - st.lastRefillAtMs);
  return Math.min(C.hearts.max, st.hearts + Math.floor(elapsed / C.hearts.refillMs));
}

/** When the next heart arrives, or `null` at full or unlimited. */
export function nextRefillAt(st: HeartsState, nowMs: number): number | null {
  const now = currentHearts(st, nowMs);
  if (now === UNLIMITED || now >= C.hearts.max) return null;
  const elapsed = Math.max(0, nowMs - st.lastRefillAtMs);
  const sinceLastWhole = elapsed % C.hearts.refillMs;
  return nowMs + (C.hearts.refillMs - sinceLastWhole);
}

export function heartsEnabled(ctx: HeartsContext): boolean {
  // `02 §5.4`: those are practice surfaces, and gating them is hostile.
  if (ctx.surface !== 'lesson' && ctx.surface !== 'checkpoint') return false;
  // Do not punish day-1 learners.
  return ctx.accountAgeDays >= C.hearts.newUserGraceDays;
}

export interface HeartLoss {
  readonly lost: boolean;
  readonly heartsAfter: number | null;
  readonly outOfHearts: boolean;
}

/**
 * Whether this attempt costs a heart.
 *
 * `matchKind` matters: `07 §3.3` says a typo match "does not cost a heart", and
 * `20 §3.2`/`§4` say a failed speech score never costs one either — punishing a
 * learner for our outage is not acceptable.
 */
export function applyWrongAttempt(
  st: HeartsState,
  nowMs: number,
  attemptNo: number,
  ctx: HeartsContext,
  matchKind: 'wrong' | 'unscored' | 'typo' | 'spelling' | 'transliterated' = 'wrong',
): HeartLoss {
  const hearts = currentHearts(st, nowMs);

  if (!heartsEnabled(ctx) || hearts === UNLIMITED) {
    return { lost: false, heartsAfter: hearts, outOfHearts: false };
  }
  if (matchKind !== 'wrong') {
    return { lost: false, heartsAfter: hearts, outOfHearts: hearts <= 0 };
  }
  // First mistakes are learning, not failure.
  if (attemptNo < C.hearts.loseOnAttemptNo) {
    return { lost: false, heartsAfter: hearts, outOfHearts: false };
  }

  const after = Math.max(0, hearts - 1);
  return { lost: true, heartsAfter: after, outOfHearts: after === 0 };
}

/** `02 §5.4`: wait · rewarded ad · 15 SRS reviews ("practice to heal") · pearls. */
export const REVIEWS_TO_HEAL = 15;

export function refill(st: HeartsState, nowMs: number): HeartsState {
  return { ...st, hearts: C.hearts.max, lastRefillAtMs: nowMs };
}

export function grantUnlimited(st: HeartsState, untilMs: number): HeartsState {
  return { ...st, unlimitedUntilMs: untilMs };
}

/** Records a spent heart, anchoring the refill timer at the moment of loss. */
export function spendHeart(st: HeartsState, nowMs: number): HeartsState {
  const hearts = currentHearts(st, nowMs);
  if (hearts === UNLIMITED) return st;
  return {
    hearts: Math.max(0, hearts - 1),
    lastRefillAtMs: nowMs,
    unlimitedUntilMs: st.unlimitedUntilMs,
  };
}
