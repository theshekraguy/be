import { describe, expect, it } from 'vitest';
import { onboardingGate } from '../gate';

describe('onboardingGate', () => {
  it('stays on the skeleton until the read resolves', () => {
    expect(onboardingGate({ status: 'pending', onboardingComplete: undefined })).toBe('loading');
    expect(onboardingGate({ status: 'pending', onboardingComplete: false })).toBe('loading');
  });

  it('sends an unfinished learner to onboarding', () => {
    expect(onboardingGate({ status: 'success', onboardingComplete: false })).toBe('onboard');
  });

  it('shows home once onboarding is done', () => {
    expect(onboardingGate({ status: 'success', onboardingComplete: true })).toBe('home');
  });

  it('shows home when the read failed, even if a stale flag says unfinished', () => {
    expect(onboardingGate({ status: 'error', onboardingComplete: false })).toBe('home');
    expect(onboardingGate({ status: 'error', onboardingComplete: undefined })).toBe('home');
  });

  it('shows home when a successful read has no flag, rather than blocking lessons', () => {
    expect(onboardingGate({ status: 'success', onboardingComplete: undefined })).toBe('home');
  });
});
