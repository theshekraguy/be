/**
 * Admin copy. English only: this surface is for the founder and editors, not
 * learners (`20 §5.3`), so it does not go through `packages/i18n`.
 *
 * Every string a screen renders lives here. JSX reads these constants.
 */
import type { AdminWordLiveGap } from '@boro/schemas';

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
  /** The signed-in shell's links to each screen. */
  navLabel: 'Admin screens',
  navHome: 'Home',
  wordsTitle: 'Word editor',
  /** TODO(spec): `21 §7` shows the screen's fields and keys, not its labels or messages. */
  wordsQueue: 'Queue',
  /** The `in_review` queue is empty. Says how a word gets there and where the others are. */
  wordsEmptyReview:
    'No words are waiting for review. A word appears here once it is in review: from Content status (Words tab, "Send to review") or loaded in review by the content pipeline. To see draft, live or archived words, change Status above.',
  wordsSaved: 'Saved.',
  wordsNothingToSave: 'No changes to save.',
  wordsApproved: 'approved',
  wordsRejected: 'rejected',
  wordsSkipped: 'skipped',
  wordsFrequency: 'freq',
  wordsIpaGb: 'IPA (GB)',
  wordsIpaUs: 'IPA (US)',
  wordsCefr: 'CEFR',
  wordsBand: 'Band',
  /** A select's "no value" option, and an absent value in read-only text. */
  wordsNone: '—',
  wordsDefinition: 'Simple English definition',
  wordsGloss: 'Bangla gloss',
  /** DBQ12 (d): `09 §4.1` asks for two glosses per sense. */
  wordsGloss2: 'Second Bangla gloss',
  /** DBQ12 (c), `21 §6` `bdErrorNote`. */
  wordsBdErrorNote: 'BD-error note (Bangla, optional)',
  wordsCollocations: 'Collocations (one per line)',
  /** CSQ15: the AI-drafted family is reviewed here before approve. */
  wordsFamily: 'Word family (one form per line, e.g. reluctance (n))',
  wordsSynonyms: 'Synonyms',
  wordsAntonyms: 'Antonyms',
  wordsExampleEn: 'Example',
  wordsExampleBn: 'Bangla translation',
  wordsMnemonics: 'Mnemonic candidates',
  wordsNoMnemonics: 'No mnemonic candidates.',
  wordsPacks: 'Packs',
  wordsNoPacks: 'In no pack.',
  wordsNote: 'Reviewer note',
  wordsApprove: 'Approve and next',
  wordsReject: 'Reject',
  wordsSkip: 'Skip',
  wordsNext: 'Next',
  wordsSave: 'Save',
  wordsKeysLabel: 'Keyboard shortcuts',
  /** Each shortcut and what it does. The bare keys work outside a text field. */
  wordsKeys: [
    { keys: 'Ctrl+Enter', does: 'approve and next' },
    { keys: '1 / 2 / 3', does: 'pick a mnemonic' },
    { keys: 's', does: 'skip' },
    { keys: 'x', does: 'reject' },
    { keys: 'Esc', does: 'leave a field' },
  ],
  wordsPlay: 'Play',
  /** AQ33: `media_assets` ids have no playable URL in v0.1, so playback is off. */
  wordsAudioUnavailable: 'Audio playback is not available yet: no audio file has a URL.',
  wordsForbidden: "Your role can't make this change",
  wordsConflict: 'Someone changed this word — reloaded',
  wordsInvalid: 'The server refused this change.',
  wordsBlankField: "A definition, an English example or an existing Bangla text can't be empty.",
  wordsRejectNeedsNote: 'Write the reason in the reviewer note to reject.',
  wordsLive: 'live',
  wordsPicked: 'picked',
  /** NQ5: approve refused — the word fails `09 §4.1`'s definition of live. */
  wordsNotReady: 'Not ready to go live (09 §4.1). Missing:',
  wordsWord: 'Word',
  wordsSenseAt: 'Sense',
  wordsExample: 'example',
  qualityTitle: 'Content quality',
  learnersTitle: 'Learner support',
  learnersSearch: 'Search',
  /** What `searchLearners` matches: an exact id, an exact email, or a username prefix. */
  learnersQuery: 'Learner id, email or username',
  learnersQueryHelp:
    'Paste a full learner id, type a full email address, or the start of a username. A guest has no email or username, so a guest can only be found by id.',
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
  /** EXT-1 / DBQ11: a lesson with an exercise that has nothing to remember cannot go live. */
  contentLessonNotReady: 'Not ready to go live. These exercises have no word or skill to remember:',
  contentExerciseNoTarget: 'no word or skill to remember',
  contentExercise: 'Exercise',
  contentInvalid: 'The server refused this move.',
  contentNotFound: 'This item no longer exists. Refresh the list.',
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
  /** One line per screen: what it is for. Home lists them; each screen repeats its own. */
  screenAbout: {
    words:
      'Review one word at a time: edit its senses, pick a mnemonic, then approve it live or reject it.',
    quality:
      'Exercises whose answers look wrong: too easy, too hard, or not separating strong learners from weak ones.',
    learners:
      'Find a learner by id, email or username and read their account, level, streak and forest.',
    content: 'Move units, lessons and words between draft, review, live and archived.',
    audit: 'Every admin change and learner lookup, newest first, with what changed.',
  },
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

/**
 * Each NQ5 gap code, as the editor names it. TODO(spec): NQ5 fixes the checks, not their
 * words. The audio ones say why the reviewer cannot fix them here.
 */
export const wordsGap: Readonly<Record<AdminWordLiveGap, string>> = {
  no_sense: 'no sense that would go live',
  too_few_glosses: 'fewer than two Bangla glosses',
  too_few_examples: 'fewer than two examples',
  example_bn_missing: 'no Bangla translation',
  example_audio_missing: 'no audio (audio is generated by T-015)',
  ipa_missing: 'no US IPA',
  word_audio_missing: 'no audio (audio is generated by T-015)',
  cefr_missing: 'no CEFR level',
  band_missing: 'no band',
  no_pack: 'in no pack',
};

/** A queue with nothing in it, for a status other than `in_review`. */
export function wordsEmptyStatus(status: string): string {
  return `No ${status} words.`;
}

/** `Sense 1 (adj)`. */
export function wordsSense(ordinal: number, pos: string): string {
  return `Sense ${ordinal} (${pos})`;
}

/** The newest approve or reject, as the word's audit row records it (P101). */
export function wordsLastReview(
  decision: 'approve' | 'reject',
  by: string | null,
  at: string,
  note: string | null,
): string {
  const verb = decision === 'approve' ? 'Approved' : 'Rejected';
  const who = by ?? 'system';
  return note === null ? `${verb} by ${who} at ${at}` : `${verb} by ${who} at ${at}: ${note}`;
}

/** A candidate's button label: its key, when it has one, then its technique. */
export function wordsCandidate(index: number, technique: string, keyed: boolean): string {
  return keyed ? `${index + 1} · ${technique}` : technique;
}
