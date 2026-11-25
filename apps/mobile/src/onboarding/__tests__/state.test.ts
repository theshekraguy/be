import { describe, expect, it } from 'vitest';
import { DailyGoal, LearningReason, OnboardingRequest } from '@boro/schemas';
import {
  INITIAL_DRAFT,
  flowElapsedMs,
  goalLabelKey,
  goalLabelValues,
  onboardingBody,
  onboardingReducer,
  reasonLabelKey,
} from '../state';

describe('onboardingReducer', () => {
  it('opens on the reason step with regular already selected', () => {
    expect(INITIAL_DRAFT).toEqual({ step: 'reason', reason: null, dailyGoal: 'regular' });
    expect(DailyGoal.options).toContain(INITIAL_DRAFT.dailyGoal);
  });

  it('replaces the reason, and will not leave the step until one is chosen', () => {
    const picked = onboardingReducer(INITIAL_DRAFT, { type: 'selectReason', reason: 'exam' });
    expect(picked.reason).toBe('exam');
    const replaced = onboardingReducer(picked, { type: 'selectReason', reason: 'ielts' });
    expect(replaced).toEqual({ step: 'reason', reason: 'ielts', dailyGoal: 'regular' });
    expect(onboardingReducer(INITIAL_DRAFT, { type: 'next' })).toBe(INITIAL_DRAFT);
  });

  it('moves to the goal and back without dropping the reason or the goal', () => {
    const withReason = onboardingReducer(INITIAL_DRAFT, { type: 'selectReason', reason: 'travel' });
    const onGoal = onboardingReducer(withReason, { type: 'next' });
    expect(onGoal.step).toBe('goal');
    const casual = onboardingReducer(onGoal, { type: 'selectGoal', dailyGoal: 'casual' });
    expect(casual.dailyGoal).toBe('casual');
    const back = onboardingReducer(casual, { type: 'back' });
    expect(back).toEqual({ step: 'reason', reason: 'travel', dailyGoal: 'casual' });
    expect(onboardingReducer(back, { type: 'back' })).toBe(back);
    const forward = onboardingReducer(back, { type: 'next' });
    expect(forward).toEqual({ step: 'goal', reason: 'travel', dailyGoal: 'casual' });
    expect(onboardingReducer(forward, { type: 'next' })).toBe(forward);
  });
});

describe('labels', () => {
  it('follows LearningReason.options, then the four goals', () => {
    expect(LearningReason.options.map(reasonLabelKey)).toEqual([
      'onboarding.reason.exam',
      'onboarding.reason.job',
      'onboarding.reason.ielts',
      'onboarding.reason.travel',
      'onboarding.reason.general',
    ]);
    expect(DailyGoal.options.map(goalLabelKey)).toEqual([
      'onboarding.goal.casual',
      'onboarding.goal.regular',
      'onboarding.goal.serious',
      'onboarding.goal.intense',
    ]);
  });

  it('names each goal by the same minutes and XP settings shows (03 ON-3)', () => {
    expect(DailyGoal.options.map(goalLabelValues)).toEqual([
      { minutes: 5, xp: 25 },
      { minutes: 10, xp: 50 },
      { minutes: 20, xp: 110 },
      { minutes: 30, xp: 170 },
    ]);
  });
});

describe('onboardingBody', () => {
  it('is null until the goal step, then the reason plus the goal', () => {
    const withReason = onboardingReducer(INITIAL_DRAFT, { type: 'selectReason', reason: 'job' });
    expect(onboardingBody(withReason)).toBeNull();
    expect(onboardingBody({ step: 'goal', reason: null, dailyGoal: 'regular' })).toBeNull();
    const body = onboardingBody(onboardingReducer(withReason, { type: 'next' }));
    expect(body).toEqual({ reason: 'job', dailyGoal: 'regular' });
    expect(OnboardingRequest.safeParse(body).success).toBe(true);
  });
});

describe('flowElapsedMs', () => {
  it('rounds a monotonic gap and refuses a backwards or non-finite clock', () => {
    expect(flowElapsedMs(1_000, 1_500.2)).toBe(500);
    expect(flowElapsedMs(0, 0.4)).toBe(0);
    expect(flowElapsedMs(2_000, 1_000)).toBe(0);
    expect(flowElapsedMs(10, 10)).toBe(0);
    expect(flowElapsedMs(0, Number.NaN)).toBe(0);
    expect(flowElapsedMs(Number.NaN, 10)).toBe(0);
    expect(flowElapsedMs(0, Number.POSITIVE_INFINITY)).toBe(0);
  });
});
