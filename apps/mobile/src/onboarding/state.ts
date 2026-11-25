/**
 * What the onboarding screen decides. Pure: the screen renders and calls the API.
 *
 * The goal starts on `regular` so the second step opens with a choice already
 * made (`03 ON-3`). Nothing here talks to the network.
 */
import type { DailyGoal, LearningReason, OnboardingRequest } from '@boro/schemas';
import type { BnKey } from '@boro/i18n';
import { dailyGoalMinutes, dailyGoalXp } from '@boro/learning-engine';

export type OnboardingStep = 'reason' | 'goal';

export interface OnboardingDraft {
  readonly step: OnboardingStep;
  readonly reason: LearningReason | null;
  readonly dailyGoal: DailyGoal;
}

/** Step 1, nothing chosen yet, daily goal already `regular`. */
export const INITIAL_DRAFT: OnboardingDraft = {
  step: 'reason',
  reason: null,
  dailyGoal: 'regular',
};

export type OnboardingAction =
  | { readonly type: 'selectReason'; readonly reason: LearningReason }
  | { readonly type: 'selectGoal'; readonly dailyGoal: DailyGoal }
  | { readonly type: 'next' }
  | { readonly type: 'back' };

export function onboardingReducer(
  draft: OnboardingDraft,
  action: OnboardingAction,
): OnboardingDraft {
  switch (action.type) {
    case 'selectReason':
      return { ...draft, reason: action.reason };
    case 'selectGoal':
      return { ...draft, dailyGoal: action.dailyGoal };
    case 'next':
      // No request exists without a reason, so Next cannot leave this step.
      if (draft.reason === null || draft.step !== 'reason') return draft;
      return { ...draft, step: 'goal' };
    case 'back':
      if (draft.step !== 'goal') return draft;
      return { ...draft, step: 'reason' };
  }
}

const REASON_KEYS = {
  exam: 'onboarding.reason.exam',
  job: 'onboarding.reason.job',
  ielts: 'onboarding.reason.ielts',
  travel: 'onboarding.reason.travel',
  general: 'onboarding.reason.general',
} as const satisfies Record<LearningReason, BnKey>;

const GOAL_KEYS = {
  casual: 'onboarding.goal.casual',
  regular: 'onboarding.goal.regular',
  serious: 'onboarding.goal.serious',
  intense: 'onboarding.goal.intense',
} as const satisfies Record<DailyGoal, BnKey>;

export function reasonLabelKey(reason: LearningReason): BnKey {
  return REASON_KEYS[reason];
}

export function goalLabelKey(goal: DailyGoal): BnKey {
  return GOAL_KEYS[goal];
}

/**
 * The minutes a goal is named for and the XP it sets (`03 ON-3`), so onboarding and
 * settings describe the same choice the same way.
 */
export function goalLabelValues(goal: DailyGoal): {
  readonly minutes: number;
  readonly xp: number;
} {
  return { minutes: dailyGoalMinutes(goal), xp: dailyGoalXp(goal) };
}

/**
 * The body for `POST /v1/me/onboarding`, or null on the reason step. The goal
 * is always one of the four: it starts as `regular`.
 */
export function onboardingBody(draft: OnboardingDraft): OnboardingRequest | null {
  if (draft.step !== 'goal' || draft.reason === null) return null;
  return { reason: draft.reason, dailyGoal: draft.dailyGoal };
}

/**
 * Milliseconds from mount to a successful submit, for `onboarding.flow_completed`.
 * The screen passes `performance.now()` — lesson elapsed uses `Date.now()`, which
 * is not monotonic. A backwards or non-finite reading is 0 so the event stays a
 * non-negative integer.
 */
export function flowElapsedMs(startedAt: number, now: number): number {
  const raw = Math.round(now - startedAt);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return raw;
}
