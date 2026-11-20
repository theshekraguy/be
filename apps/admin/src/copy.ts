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
  /** TODO(spec): the brief says a generic failure offers a retry and does not name the button. */
  retry: 'Try again',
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
  learnersSearch: 'Search',
  /** TODO(spec): the brief doesn't name the search field. */
  learnersQuery: 'Learner',
  learnersName: 'Name',
  learnersUsername: 'Username',
  learnersEmail: 'Email',
  /** TODO(spec): the column is "guest/account"; the header word is not given. */
  learnersAccount: 'Account',
  learnersGuest: 'Guest',
  /**
   * TODO(spec): the detail card lists "guest" as a fact and doesn't give the
   * yes/no words. The table uses Guest/Account for the same boolean.
   */
  learnersYes: 'Yes',
  learnersNo: 'No',
  learnersStatus: 'Status',
  learnersJoined: 'Joined',
  learnersLastActive: 'Last active',
  learnersLevel: 'Level',
  learnersBand: 'Band',
  learnersSubLevel: 'Sub-level',
  learnersTotals: 'Totals',
  learnersXp: 'XP',
  learnersPearls: 'Pearls',
  learnersLessons: 'Lessons completed',
  learnersMistakes: 'Open mistakes',
  learnersStreak: 'Streak',
  learnersCurrent: 'Current',
  learnersLongest: 'Longest',
  learnersLastActiveDay: 'Last active day',
  learnersForest: 'Forest',
  learnersTrees: 'Trees',
  learnersMatured: 'Matured words',
  learnersBack: 'Back to search',
  learnersUnavailable: "Changes (comp, repair, deletion) aren't available yet.",
  learnersForbidden: "Your role can't view learners",
  learnersNotFound: 'No learner with that id.',
  /** TODO(spec): the brief requires an empty-state line and does not give its words. */
  learnersEmpty: 'No matching learners.',
  /** TODO(spec): the brief sets the minimum and does not give the error words. */
  learnersQueryTooShort: 'Enter at least 2 characters.',
  /** TODO(spec): the brief sets the maximum and does not give the error words. */
  learnersQueryTooLong: 'Enter at most 254 characters.',
  /**
   * TODO(spec): specified for a blank display name. A null username, email, or
   * time uses it too, so a blank cell is not mistaken for a missing render.
   */
  learnersNone: '—',
  contentTitle: 'Content status',
  auditTitle: 'Audit log',
  auditActorId: 'Actor id',
  auditAction: 'Action',
  auditEntityType: 'Entity type',
  auditEntityId: 'Entity id',
  auditApply: 'Apply',
  auditClear: 'Clear',
  auditTime: 'Time',
  /** TODO(spec): the column is entity type and id together; the header word is not given. */
  auditEntity: 'Entity',
  auditIp: 'IP',
  auditLoadMore: 'Load more',
  auditForbidden: "Your role can't read the audit log",
  /** TODO(spec): the brief requires an empty-state line and does not give its words. */
  auditEmpty: 'No audit entries.',
  /** TODO(spec): the brief requires a field error for a non-UUID id and does not give its words. */
  auditInvalidId: 'Enter a valid id.',
  /** TODO(spec): the brief says a row expands and does not name the control. */
  auditExpand: 'Show before and after',
  auditCollapse: 'Hide before and after',
  auditBefore: 'Before',
  auditAfter: 'After',
  /**
   * TODO(spec): the brief uses this for a null before/after side. A null actor,
   * entity or IP uses it too, so a blank cell is not mistaken for a missing render.
   */
  auditNone: '—',
  contentKind: {
    unit: 'Units',
    lesson: 'Lessons',
    word: 'Words',
  },
  contentStatus: 'Status',
  /** The filter value that means "no status param". The other options are the status codes. */
  contentStatusAll: 'all',
  /** TODO(spec): the brief says a search box and does not give its label. */
  contentSearch: 'Search',
  contentLabel: 'Label',
  contentUpdated: 'Updated',
  contentSendToReview: 'Send to review',
  contentApprove: 'Approve (make live)',
  contentBackToDraft: 'Back to draft',
  contentArchive: 'Archive',
  contentForbidden: "Your role can't make this change",
  contentConflict: 'Someone changed this — refreshed',
  contentConfirm: 'This makes it visible to learners',
  /** TODO(spec): the brief requires a confirm and does not name these buttons. */
  contentConfirmDo: 'Confirm',
  contentConfirmCancel: 'Cancel',
  contentLoadMore: 'Load more',
  /** TODO(spec): the brief does not give the empty-list words. */
  contentEmpty: 'No content matches.',
  qualityAll: 'All',
  qualityTooEasy: 'Too easy',
  qualityTooHard: 'Too hard',
  qualityNonDiscriminating: 'Non-discriminating',
  /**
   * TODO(spec): the brief names what each column shows and does not give the
   * header words. Median time is seconds (`medianElapsedMs` ÷ 1000), so the
   * header carries the unit.
   */
  qualityExercise: 'Exercise',
  qualityType: 'Type',
  qualityLesson: 'Lesson',
  qualityAttempts: 'Attempts',
  qualityCorrect: 'Correct %',
  qualityMedian: 'Median time (s)',
  qualityDiscrimination: 'Discrimination',
  qualityFlags: 'Flags',
  qualityLoadMore: 'Load more',
  qualityForbidden: "Your role can't read content quality",
  /**
   * A null lesson, rate, time or discrimination. An item with no flags uses it
   * too, so a blank cell is not mistaken for a missing render.
   */
  qualityNone: '—',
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

/** The empty quality list. `minAttempts` is `CONTENT_QUALITY.minAttempts`. */
export function qualityEmptyCopy(minAttempts: number): string {
  return `Nothing flagged yet — items need at least ${minAttempts} attempts before they show here.`;
}

/** The too-easy rule, as the brief states it. `percent` is `tooEasyAbove` as a percent. */
export function qualityTooEasyRule(percent: number, minAttempts: number): string {
  return `Too easy: over ${percent}% right, at least ${minAttempts} attempts`;
}

/**
 * TODO(spec): the brief gives the too-easy sentence and says each rule gets a
 * line like it. Too hard follows that sentence with `tooHardBelow`.
 */
export function qualityTooHardRule(percent: number, minAttempts: number): string {
  return `Too hard: under ${percent}% right, at least ${minAttempts} attempts`;
}

/**
 * TODO(spec): same as too hard. The threshold is `minDiscrimination`, which is
 * not a percent.
 */
export function qualityNonDiscriminatingRule(discrimination: string, minAttempts: number): string {
  return `Non-discriminating: discrimination under ${discrimination}, at least ${minAttempts} attempts`;
}
