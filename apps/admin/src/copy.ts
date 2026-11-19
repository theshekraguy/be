/**
 * Admin copy. English only: this surface is for the founder and editors, not
 * learners (`20 §5.3`), so it does not go through `packages/i18n`.
 *
 * Every string a screen renders lives here. JSX reads these constants.
 */

export const copy = {
  appName: 'Boro Eilish admin',
  signInTitle: 'Sign in',
  email: 'Email',
  password: 'Password',
  signIn: 'Sign in',
  wrongCredentials: 'Wrong email or password',
  tooManyAttempts: 'Too many attempts, try again later',
  /** TODO(spec): the brief names 401 and 429 only. */
  invalidInput: 'Enter a valid email and password.',
  /** TODO(spec): no copy is specified for any other failure. */
  unexpected: 'Something went wrong. Try again.',
  signOut: 'Sign out',
  /** TODO(spec): no loading copy is specified. */
  loading: 'Loading…',
  rolesLabel: 'Roles',
  off: 'The admin surface is off on this server',
  /** TODO(spec): unknown URLs are not specified. */
  notFound: 'This page does not exist.',
  dashboardTitle: 'Admin',
  wordsTitle: 'Word editor',
  qualityTitle: 'Content quality',
  learnersTitle: 'Learner support',
  contentTitle: 'Content status',
  auditTitle: 'Audit log',
  tasks: {
    words: 'T-071',
    quality: 'T-072',
    learners: 'T-073',
    content: 'T-074',
    audit: 'T-074',
  },
} as const;

export type AdminTask = (typeof copy.tasks)[keyof typeof copy.tasks];

/** The placeholder line each unbuilt screen shows, naming the task that builds it. */
export function builtBy(task: string): string {
  return `${task} builds this screen.`;
}

export type LoginFailure = 'credentials' | 'rate' | 'invalid' | 'generic';

export function loginErrorCopy(kind: LoginFailure): string {
  switch (kind) {
    case 'credentials':
      return copy.wrongCredentials;
    case 'rate':
      return copy.tooManyAttempts;
    case 'invalid':
      return copy.invalidInput;
    case 'generic':
      return copy.unexpected;
  }
}
