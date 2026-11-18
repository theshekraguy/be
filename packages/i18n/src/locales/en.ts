import type { BnKey } from './bn.js';

/**
 * The English catalogue.
 *
 * Typed as `Record<BnKey, string>` on purpose: `bn` is the source of truth, so a key
 * added to Bangla and forgotten here is a COMPILE ERROR, and a key here that Bangla
 * does not have will not typecheck either. That is how I1 — "every learner-visible
 * string exists in `bn` and `en`" — is enforced rather than merely intended.
 *
 * `01 §9` sets the English voice: simple, short sentences, never idiomatic in
 * instructional copy. It is a functional translation, not a localisation — the Bangla
 * carries the personality, and `04 §1.1.1` is explicit that the English tagline
 * carries none of the original's wordplay.
 */
export const en: Record<BnKey, string> = {
  // ── brand ───────────────────────────────────────────────────────────────────
  'app.name': 'Boro Eilish',
  /** `04 §1.1.1`: a functional gloss. The rhymes do not survive translation, and for
   *  English-language marketing a positioning line is preferred to a literal one. */
  'app.tagline': 'Grow your hilsha, build your English',

  // ── navigation ──────────────────────────────────────────────────────────────
  'nav.learn': 'Learn',
  'nav.review': 'Review',
  'nav.forest': 'Forest',
  'nav.profile': 'Profile',
  'nav.english': 'English',

  // ── the lesson loop ─────────────────────────────────────────────────────────
  'lesson.start': 'Start',
  'lesson.continue': 'Continue',
  'lesson.check': 'Check',
  'lesson.next': 'Next',
  'lesson.skip': 'Not now',
  'lesson.correct': 'Correct!',
  'lesson.correctAnswer': 'Correct answer: {{answer}}',
  'lesson.wrong': 'Not this time',
  'lesson.almost': 'Almost — check the spelling',
  'lesson.spellingNote': 'Correct. There is another accepted spelling',
  'lesson.explain': 'Explain this',
  'lesson.complete': 'Lesson complete!',
  'lesson.perfect': 'Perfect round!',
  'lesson.xpEarned': 'You earned {{xp}} XP',

  // ── hearts ──────────────────────────────────────────────────────────────────
  'hearts.remaining': '{{count}} hearts left',
  'hearts.empty': 'Out of hearts',
  'hearts.refillAt': 'Next heart at {{time}}',
  'hearts.healByPractice': 'Do {{count}} reviews to get a heart back',
  'hearts.unlimited': 'Unlimited hearts',

  // ── streak ──────────────────────────────────────────────────────────────────
  'streak.days': '{{count}}-day streak',
  'streak.extended': 'Streak extended!',
  'streak.atRisk': "Today's streak is still open",
  'streak.repairAvailable': 'You can bring your streak back — {{hours}} hours left',
  'streak.repairFree': 'Free this time',
  'streak.frozen': 'A freeze was used',
  'streak.longest': 'Longest: {{count}} days',

  // ── the forest ──────────────────────────────────────────────────────────────
  'forest.title': 'Underwater Forest',
  'forest.score': 'Forest score {{score}}',
  'forest.stageUp': 'Your tree grew!',
  'forest.treeComplete': 'The tree is complete',
  'forest.gpToday': '{{gp}} GP today',
  'forest.gpCapped': "Today's GP is full. More tomorrow",
  'forest.wilting': 'Your tree is drooping a little — it will perk up when you return',
  'forest.journal': 'Word journal',
  'forest.journalEmpty': 'No words have matured yet. Keep reviewing',
  'forest.wordMatured': '{{word}} has matured — it is in your journal',

  // ── review ──────────────────────────────────────────────────────────────────
  'review.todaysSet': "Today's {{count}}",
  'review.nextDue': 'Next review',
  'review.noneDue': 'Reviews done for today',
  'review.sessionXp': '{{xp}} XP this session',
  'review.mistakeLedger': 'Mistake ledger',
  'review.mistakeGroup': '{{label}} — {{count}}',

  // ── ranks ───────────────────────────────────────────────────────────────────
  'rank.jatka': 'Jatka',
  'rank.kishor': 'Young Hilsha',
  'rank.purno': 'Full Hilsha',
  'rank.boro': 'Boro Eilish',

  // ── levels ──────────────────────────────────────────────────────────────────
  'band.beginner': 'Beginner',
  'band.medium': 'Medium',
  'band.advanced': 'Advanced',

  // ── onboarding ──────────────────────────────────────────────────────────────
  'onboarding.welcome': "Let's begin",
  'onboarding.whyLearn': 'Why do you want to learn English?',
  'onboarding.reason.job': 'For work',
  'onboarding.reason.study_abroad': 'To study abroad',
  'onboarding.reason.exam': 'For an exam',
  'onboarding.reason.travel': 'For travel',
  'onboarding.reason.self_improvement': 'For myself',
  'onboarding.dailyGoal': 'How much time can you give each day?',
  'onboarding.goal.casual': 'Casual — 5 minutes',
  'onboarding.goal.regular': 'Regular — 10 minutes',
  'onboarding.goal.serious': 'Serious — 20 minutes',
  'onboarding.goal.intense': 'Intense — 30 minutes',

  // ── placement ───────────────────────────────────────────────────────────────
  'placement.title': "Let's find your level",
  'placement.result': 'You are at {{band}}',
  'placement.hitCeiling': 'You are ready for this course — Medium is coming soon',

  // ── errors ──────────────────────────────────────────────────────────────────
  'error.offline': 'No internet. You can keep going with what you have downloaded',
  'error.syncPending': 'Your progress will save as soon as you are back online',
  'error.retry': 'Try again',
  'error.generic': 'Something went wrong. Please try again',
  'error.rateLimited': 'That was a bit fast. Try again in {{seconds}} seconds',
  'error.sessionExpired': 'Please sign in again',
  'error.lessonLocked': 'This lesson is not open yet. Finish the previous one',
  'error.questNotComplete': "Finish all of today's quests to open the chest",
  'error.sessionIncomplete': 'Some questions in this lesson are still left. Finish them first',
  'error.outOfHearts': 'Out of hearts. Wait, or do some reviews to get one back',
  'error.credentialsInvalid': 'That email and password do not match',
  'error.emailAlreadyRegistered': 'There is already an account with this email. Sign in',
  'error.unscored': 'We could not score that right now — we will check it later. No heart was lost',

  // ── loading and empty states ────────────────────────────────────────────────
  'loading.default': 'One moment',
  'loading.chingri': 'Chingri is looking for it…',

  // ── settings ────────────────────────────────────────────────────────────────
  'settings.title': 'Settings',
  'settings.language': 'Language',
  'settings.banglaNumerals': 'Bangla numerals',
  'settings.dataSaver': 'Data saver',
  'settings.liteMode': 'Lite mode',
  'settings.haptics': 'Vibration',
  'settings.reduceMotion': 'Reduce motion',
  'settings.theme': 'Theme',
  'settings.theme.system': 'Match my phone',
  'settings.theme.light': 'Light',
  'settings.theme.dark': 'Dark',
  'settings.notifications': 'Notifications',
  'settings.deleteAccount': 'Delete my account',
  'settings.exportData': 'Download my data',

  // ── a11y ────────────────────────────────────────────────────────────────────
  'a11y.heartsRemaining': '{{count}} hearts remaining',
  'a11y.treeStage': 'Tree at stage {{stage}}',
  'a11y.playAudio': 'Play the word',
  'a11y.recordAnswer': 'Say your answer',
};
