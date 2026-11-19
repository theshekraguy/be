/**
 * Whether home may render. Pure: the screen only reads `GET /v1/me`.
 *
 * A failed read is home. Onboarding can happen later, and a dead `/v1/me` must
 * not lock a learner out of lessons.
 */
export type GateDecision = 'loading' | 'onboard' | 'home';

export interface MeGate {
  readonly status: 'pending' | 'error' | 'success';
  /** Absent until the read has succeeded. Ignored while pending or failed. */
  readonly onboardingComplete: boolean | undefined;
}

export function onboardingGate(me: MeGate): GateDecision {
  switch (me.status) {
    case 'pending':
      return 'loading';
    case 'error':
      return 'home';
    case 'success':
      return me.onboardingComplete === false ? 'onboard' : 'home';
  }
}
