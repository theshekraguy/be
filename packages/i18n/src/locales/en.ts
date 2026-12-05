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
  'nav.home': 'Home',
  'nav.me': 'Me',
  'nav.back': 'Back',
  'lesson.quit': 'Quit lesson',
  'lesson.quitTitle': 'Leave the lesson?',
  'lesson.quitBody': 'What you have learned so far stays.',
  'lesson.quitConfirm': 'Leave',
  'lesson.run': '{{count}} in a row!',
  'error.offlineBanner': 'No internet. Showing what is saved',
  'error.retryShort': 'Try again',
  'home.today': 'Today',
  'home.heroPosition': 'Lesson {{n}} of {{count}}',
  'home.startReview': 'Start review',
  'home.pearls': '{{count}} pearls',
  'home.streakExplain':
    'Your streak grows by a day when you do at least one lesson or review that day. Miss a day and it pauses — nothing you have earned goes down.',
  'home.pearlsExplain':
    'You collect pearls by finishing lessons and opening the daily quest chest.',
  'home.rankExplain':
    'Your hilsa shows your skill, not your XP. It grows as your lessons and reviews show more skill — it never shrinks.',
  'me.reportWeek': 'This week',
  'me.reportLine': '{{xp}} XP · {{lessons}} lessons · {{minutes}} min',
  'me.achievementsCount': '{{count}} unlocked',
  'review.hubLedger': 'Redo what you got wrong until it sticks',
  /** TODO(copy): Review hub entry for Vocabulary Lab packs (P76). */
  'review.hubPacks': 'Word packs',
  'review.hubPacksDetail': 'Browse words by theme',

  // ── vocabulary lab (`03 LB-3`, AQ29) ─────────────────────────────────────────
  /** TODO(copy) */
  'vocab.title': 'Word packs',
  /** TODO(copy): untitled pack fallback — "Pack" + ordinal. */
  'vocab.packFallback': 'Pack {{n}}',
  /** TODO(copy) */
  'vocab.progress': '{{started}}/{{total}} started',
  /** TODO(copy) */
  'vocab.wordCount': '{{count}} words',
  /** TODO(copy) */
  'vocab.empty': 'No packs yet. Coming soon.',
  /** TODO(copy): section headers by pack type. */
  'vocab.type.frequency': 'Frequency',
  'vocab.type.function': 'Function',
  'vocab.type.bd_context': 'Bangladesh context',
  'vocab.type.exam': 'Exam',
  'vocab.type.collocation': 'Collocations',
  'vocab.type.phrasal': 'Phrasal verbs',
  /** TODO(copy): status chips. */
  'vocab.status.new': 'New',
  'vocab.status.learning': 'Learning',
  'vocab.status.mature': 'Mature',
  /** TODO(copy) */
  'vocab.definition': 'Definition',
  /** TODO(copy): the new-word card's English definition, shown last and small (P158). */
  'vocab.definitionEn': 'In English',
  /** TODO(copy) */
  'vocab.example': 'Example',
  /** TODO(copy) */
  'vocab.mnemonic': 'Mnemonic',
  /** TODO(copy): deck study (P114) — the button on a pack's word list. */
  'vocab.study': 'Study this pack',
  /** TODO(copy): the label over a word the learner meets for the first time. */
  'vocab.deck.newWord': 'New word',
  /** TODO(copy): from the new-word card to its exercise. */
  'vocab.deck.practise': 'Practise it',
  /** TODO(copy) */
  'vocab.deck.done': 'Pack practice done',
  /** TODO(copy): nothing due and nothing new left in this pack. */
  'vocab.deck.empty': 'Nothing to study in this pack today. Come back tomorrow',
  /** TODO(copy): new words are left, but today's allowance (`07 §2.3`) is spent. */
  'vocab.deck.limitReached': "That's all the new words for today. More tomorrow",
  'vocab.deck.scheduled': "You're already learning these words",
  'vocab.deck.nextReviewToday': 'Next review: later today',
  'vocab.deck.nextReviewOn': 'Next review: {{date}}',
  /** TODO(copy) */
  'vocab.deck.backToPack': 'Back to the pack',

  // ── My Words (`02 §6.6`, T-046). TODO(copy) ────────────────────────────────────
  'review.hubMyWords': 'My Words',
  'review.hubMyWordsDetail': 'Keep the new words you meet outside the app',
  'myWords.title': 'My Words',
  'myWords.inputLabel': 'Type an English word, or paste a sentence',
  'myWords.placeholder': 'For example: bazaar',
  'myWords.add': 'Add',
  'myWords.pickTitle': 'Which words do you want to keep?',
  'myWords.pickDone': 'Done',
  'myWords.pickAllKnown': 'You already know or have kept every word in this sentence',
  'myWords.noWord': 'There is no English word here',
  'myWords.added': 'Added "{{word}}"',
  'myWords.already': '"{{word}}" is already in My Words',
  'myWords.queued': 'Saved "{{word}}" on your phone. It will be added when you are online',
  'myWords.state.pending': 'Not in our list yet',
  'myWords.state.aiDraft': 'AI draft — we are checking it',
  'myWords.state.unavailable': 'We cannot add this word',
  'myWords.remove': 'Remove',
  'myWords.removeLabel': 'Remove "{{word}}"',
  'myWords.study': 'Practise My Words',
  'myWords.empty': 'No words yet. When you meet a new word, add it here',
  'myWords.deck.done': 'Practice done',
  'myWords.deck.empty': 'Nothing to practise today. Add new words, or come back tomorrow',
  'myWords.deck.back': 'Back to My Words',

  // ── Notebook (`03 RV-7`, T-047b). TODO(copy): drafts, founder to review ──────────
  /** TODO(copy): Me entry (P129). */
  'notebook.title': 'Notebook',
  'notebook.entryDetail': 'Your notes, in your own words',
  'notebook.new': 'New note',
  /** TODO(copy): the search box. */
  'notebook.searchLabel': 'Search your notes',
  'notebook.searchPlaceholder': 'e.g. present perfect',
  'notebook.searchEmpty': 'No note matches',
  /** TODO(copy): offline search reads only this phone's copy (P128). */
  'notebook.searchOffline': 'Offline: searched the notes on this phone',
  'notebook.empty': 'No notes yet. Write down what you learn, in your own words.',
  'notebook.folderEmpty': 'No notes in this folder',
  'notebook.untitled': 'Untitled',
  /** TODO(copy): folders. */
  'notebook.folderAll': 'All notes',
  'notebook.folderNone': 'No folder',
  'notebook.folderNew': 'New folder',
  'notebook.folderName': 'Folder name',
  'notebook.folderSave': 'Save',
  'notebook.folderRename': 'Rename',
  'notebook.folderDelete': 'Delete folder',
  'notebook.folderDeleteBody': 'Its notes are kept, outside any folder.',
  'notebook.cancel': 'Cancel',
  /** TODO(copy): the editor. */
  'notebook.titleLabel': 'Title',
  'notebook.titlePlaceholder': 'Title (optional)',
  'notebook.bodyLabel': 'Note',
  'notebook.bodyPlaceholder': 'Write here…',
  /** TODO(copy): the toolbar: each label is drawn in its own style. */
  'notebook.bold': 'Bold',
  'notebook.italic': 'Italic',
  'notebook.highlight': 'Highlight',
  'notebook.bullet': 'List',
  'notebook.folderLabel': 'Folder',
  /** TODO(copy): every write is kept on the phone first and synced later (P127). */
  'notebook.saved': 'Saved on this phone',
  'notebook.saving': 'Saving…',
  'notebook.saveFailed': "Couldn't save. Try typing again.",
  'notebook.tooLong': 'This note is too long. Shorten it a little.',
  'notebook.delete': 'Delete note',
  'notebook.deleteTitle': 'Delete this note?',
  'notebook.deleteBody': 'It will be removed from all your devices.',
  /** TODO(copy): a note edited elsewhere whose formatted body has not downloaded yet. */
  'notebook.notDownloaded':
    'This note has not fully downloaded yet. You can edit it when you are online.',
  'notebook.notFound': 'Note not found',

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
  /** TODO(copy): sheet title / affordance — brief wants "Explain". */
  'lesson.explain': 'Explain',
  /** TODO(copy): sheet close — brief T-029b. */
  'lesson.explainGotIt': 'Got it',
  /** TODO(copy): tier-2 tag on the sheet. */
  'lesson.explainSimpler': 'In simpler words',
  /** TODO(copy): calm line when the sheet cannot load (404 / network). */
  'lesson.explainLoadError': 'The explanation is unavailable. Continue the lesson.',
  'lesson.complete': 'Lesson complete!',
  'lesson.perfect': 'Perfect round!',
  'lesson.xpEarned': 'You earned {{xp}} XP',
  'lesson.playAudio': 'Play audio',
  'lesson.audioPlaying': 'Playing audio',
  'lesson.stopAudio': 'Stop audio',
  'lesson.audioError': 'Audio did not play. Try again',
  /** Dictation plays used, against the item's cap. */
  'lesson.replays': '{{n}} of {{max}}',
  'lesson.tapWordsInOrder': 'Tap the words in order',
  'lesson.blank': 'Blank',
  'lesson.typeHere': 'Type here',
  /**
   * TODO(copy): `error_correct` (`02 §5.2`). Tap the wrong word, then type the
   * replacement for that span — not the whole sentence.
   */
  'lesson.spanHint': 'Tap the wrong word, then type the fix',
  /** TODO(copy): the field stays on screen, disabled, until a span is chosen. */
  'lesson.spanPlaceholder': 'Type the correct word',
  'lesson.progress': 'Lesson progress',
  'lesson.selected': 'Selected',
  'lesson.paired': 'Paired',
  'lesson.pearlsEarned': 'You earned {{count}} pearls',
  'lesson.stat.xpValue': '+{{xp}} XP',
  'lesson.stat.pearls': 'pearls',
  'lesson.stat.streak': 'day streak',
  'lesson.stat.gp': 'GP',
  'lesson.treeGrewLittle': 'Your tree grew a little',
  'lesson.gpEarned': 'You earned {{gp}} GP',
  'lesson.dailyGoal': "Today's goal: {{earned}} / {{target}} XP",
  'lesson.goHome': 'Go home',
  /**
   * TODO(copy): draft for the checkpoint block on the results screen (GQ25).
   * The fail line must stay calm — it never says the learner failed.
   */
  'lesson.checkpointHeading': 'Unit checkpoint',
  'lesson.checkpointScore': '{{n}}% right first time',
  'lesson.checkpointPassed': 'Passed — on to the next unit',
  'lesson.checkpointFirmUp': "Let's firm these up",
  /** A repair lesson with no title in `translations`. `n` is that lesson's ordinal. */
  'lesson.checkpointLesson': 'Lesson {{n}}',
  'lesson.unsupported': 'This question cannot be opened yet',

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
  'streak.notYetToday': 'Not yet today',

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
  'forest.species.hijol': 'Hijol',
  'forest.species.koroch': 'Koroch',
  'forest.species.sundari': 'Sundari',
  'forest.species.bot': 'Bot',
  'forest.stageLabel': 'Stage {{stage}}',
  'forest.maturedWords': '{{count}} words have matured',
  'forest.noTree': 'Your first tree grows after your first lesson',
  /** `{{total}}` is the engine's max stage (5). */
  'forest.stageOf': 'Stage {{stage}} of {{total}}',
  'forest.dateRange': '{{start}} to {{end}}',
  'forest.growing': 'Growing',
  /** A finished tree. The journal stays (I4). */
  'forest.status.sealed': 'Sealed',
  'forest.status.active': 'Active',
  /** At or above the thriving cut. A word, never the vigour number (I4). */
  'forest.vigour.thriving': 'Thriving',
  /** Below the cut. Resting — never dying, never a loss (I4). */
  'forest.vigour.resting': 'Resting',
  'forest.learned': 'Learned {{date}}',
  /** The forgotten tag. The brief names both languages. */
  'forest.forgottenTag': 'Review again',
  'forest.onlyForgotten': "Only words I've forgotten",
  /**
   * The forgotten filter is on and none of the loaded rows match. Not an error.
   * TODO(spec): the brief says "an empty line" and does not give the words.
   */
  'forest.forgottenNone': 'None of the words shown have been forgotten',
  /** Empty forest scene — `03 §7.7`. TODO(copy): English line. */
  'forest.scene.empty': 'Start learning today and the seed will sprout.',
  /** Canvas accessibility summary when the forest has trees. TODO(copy). */
  'forest.scene.a11y': '{{count}} trees. Active tree at stage {{stage}}.',
  /** Canvas accessibility summary when there are no trees yet. TODO(copy). */
  'forest.scene.a11yEmpty': 'Empty forest. Start learning today and the seed will sprout.',
  'forest.sheet.allWords': 'See all words',
  'forest.share': 'Share',
  /** TODO(copy): founder may retune the wording. */
  'forest.share.headlineBn': 'আমার পানির নিচের বনে {{count}}টি গাছ',
  /** Singular/plural like `review.dueDay` / `dueDays`. TODO(copy). */
  'forest.share.headlineEnOne': '{{count}} tree in my underwater forest',
  'forest.share.headlineEn': '{{count}} trees in my underwater forest',
  /** TODO(copy). */
  'forest.share.wordsLabelBn': 'শব্দ শিখেছি',
  /** TODO(copy). */
  'forest.share.wordsLabelEn': 'words learned',
  'forest.share.wordmark': 'বড় ইলিশ',
  'forest.share.domain': 'boroeilish.com',
  'forest.share.langBn': 'বাংলা',
  'forest.share.langEn': 'English',
  /** TODO(copy). */
  'forest.share.fail': 'Could not share. Try again',
  'forest.share.previewA11y': 'Share card preview',

  // ── review ──────────────────────────────────────────────────────────────────
  'review.todaysSet': "Today's {{count}}",
  'review.nextDue': 'Next review',
  /** Coarse wait until the card is due. `n` rounds up, at least 1, and follows the numeral setting. */
  'review.dueMinutes': 'in {{n}} min',
  'review.dueHours': 'in {{n}} h',
  /** English needs a singular; Bangla does not (same text as dueDays). */
  'review.dueDay': 'in {{n}} day',
  'review.dueDays': 'in {{n}} days',
  'review.noneDue': 'Reviews done for today',
  'review.sessionXp': '{{xp}} XP this session',
  'review.mistakeLedger': 'Mistake ledger',
  'review.mistakeGroup': '{{label}} — {{count}}',

  // ── mistake ledger (`03 RV-2`, P58) ─────────────────────────────────────────
  'mistakes.entry': 'My mistakes',
  'mistakes.practise': 'Practise my mistakes',
  'mistakes.yourAnswer': 'Your answer: {{answer}}',
  'mistakes.correctAnswer': 'Correct: {{answer}}',
  'mistakes.progress': '{{done}} / {{total}} days',
  'mistakes.empty':
    'Mistakes collect here. They leave after {{count}} correct answers on different days.',
  'mistakes.cleared': 'Cleared from your ledger',
  'mistakes.anotherDay': 'Get it right on another day to clear it',
  'mistakes.answered': 'Answered {{count}}',
  'mistakes.correctCount': '{{count}} correct',
  'mistakes.clearedCount': '{{count}} cleared',
  'mistakes.back': 'Back to my mistakes',

  'home.allLessonsDone': 'All lessons are done for now',
  'home.nothingDue': 'Nothing is due right now',
  'home.dueCount': '{{count}} reviews due',
  'home.quests': "Today's quests",
  'home.questProgress': 'Progress {{progress}} / {{target}}',
  'home.questDone': 'Done',
  'home.claimChest': 'Open the chest',
  'home.chestOpened': 'The chest is open',
  'home.achievements': 'Achievements',
  /** TODO(copy) */
  'home.report': 'Report',

  // ── the unit map (`03 PA-1`) ────────────────────────────────────────────────
  'path.see': 'See the path',
  'path.unit': 'Unit {{n}}',
  'path.done': '{{done}} / {{total}} done',
  'path.lockedHint': 'Finish the lessons before this one',
  'path.jump': 'Go to the current lesson',
  'path.lessonComplete': 'Lesson complete',
  'path.lessonLocked': 'Lesson locked',
  'path.empty': 'There are no lessons yet',

  // ── offline packs (`03 PA-6`, T-031c) ──────────────────────────────────────
  // TODO(spec): PA-6 names the size-before-download step, not its words (P102).
  'offline.download': 'Download for offline',
  'offline.available': 'Available offline',
  // TODO(spec): the remove-download words are not in the docs (P109).
  'offline.remove': 'Remove download',
  'offline.removeTitle': 'Remove {{unit}} from this phone?',
  'offline.removeBody': 'Frees {{size}}. With internet, the lessons work just as before.',
  'offline.removeConfirm': 'Remove',
  'offline.removeFailed': "Couldn't remove it. Try again.",
  'offline.sheetTitle': 'Download {{unit}}?',
  'offline.sheetBody': '{{size}}. The lessons in this unit will work without internet.',
  'offline.confirm': 'Download',
  'offline.cancel': 'Not now',
  'offline.sizeKb': '{{n}} KB',
  'offline.sizeMb': '{{n}} MB',
  'offline.failed': "Couldn't download. Check your connection and try again.",
  'offline.unavailable': "This unit can't be downloaded yet.",
  // TODO(copy): offline download is a Super feature (AQ32, P144). Explanation only —
  // there is no way to buy Super in v0.1, and `08 §2.5` names no offline paywall.
  'offline.superOnlyTitle': 'Offline lessons are part of Boro Super',
  'offline.superOnlyBody':
    'With Super, you can download any unit and learn without internet. Online, every lesson works as before.',
  'offline.superOnlyClose': 'Got it',
  // TODO(spec): the offline end-of-lesson words are not in the docs (P105).
  'lesson.offlineDoneTitle': 'Lesson done — saved on this phone',
  'lesson.offlineDoneBody': "Your XP and progress will be added when you're back online.",
  // TODO(spec): the spoken suffix for a provisional number is not in the docs (P108).
  'sync.provisional': '{{label}}, not synced yet',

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
  'onboarding.reason.exam': 'For an exam',
  'onboarding.reason.job': 'For work',
  'onboarding.reason.ielts': 'For IELTS',
  'onboarding.reason.travel': 'To travel or move abroad',
  'onboarding.reason.general': 'For myself',
  'onboarding.dailyGoal': 'How much time can you give each day?',
  'onboarding.goal.casual': 'Casual — {{minutes}} min · {{xp}} XP',
  'onboarding.goal.regular': 'Regular — {{minutes}} min · {{xp}} XP',
  'onboarding.goal.serious': 'Serious — {{minutes}} min · {{xp}} XP',
  'onboarding.goal.intense': 'Intense — {{minutes}} min · {{xp}} XP',
  'onboarding.next': 'Next',
  'onboarding.done': 'Done',
  /** TODO(spec): the brief asks for a back affordance and does not name its label. */
  'onboarding.back': 'Back',

  // ── placement ───────────────────────────────────────────────────────────────
  'placement.title': "Let's find your level",
  /** TODO(spec): the brief asks for a short line under the title and does not give its words. */
  'placement.intro': 'A few questions. Or start at Beginner.',
  'placement.start': "Let's start",
  'placement.skip': "I'm completely new",
  'placement.progress': '{{current}}/{{total}}',
  /** `03 ON-4`. */
  'placement.resultHeading': 'This is where you start',
  'placement.result': 'You are at {{band}} {{subLevel}}',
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
  /** TODO(copy): `ENTITLEMENT_REQUIRED` — a feature the learner's plan does not include (AQ32). */
  'error.entitlementRequired': 'This is part of Boro Super. Everything else works as before',
  'error.mistakeNotFound': 'That mistake is not open in your ledger. Choose another',
  /** TODO(copy): `NEW_CARD_LIMIT_REACHED` (P114). */
  'error.newCardLimit': "That's all the new words for today. Try again tomorrow",
  'error.myWordInvalid': 'Type one English word or a short phrase',
  'error.insufficientPearls': 'You need more pearls for this. Finish a lesson to earn some',
  'error.cosmeticAlreadyOwned': 'You already have this. No pearls were taken',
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
  /**
   * TODO(copy): draft for the settings screen (T-057a, `03 §14`).
   * The goal lines show the engine's XP target. `০১২৩` and `বাংলা` are the
   * option's own writing, not a translation of it.
   */
  'settings.dailyGoal': 'Daily goal',
  'settings.goal.casual': 'Casual — {{minutes}} min · {{xp}} XP',
  'settings.goal.regular': 'Regular — {{minutes}} min · {{xp}} XP',
  'settings.goal.serious': 'Serious — {{minutes}} min · {{xp}} XP',
  'settings.goal.intense': 'Intense — {{minutes}} min · {{xp}} XP',
  'settings.dataSaver.off': 'Off',
  'settings.dataSaver.on': 'On',
  'settings.dataSaver.wifiOnly': 'Wi-Fi only',
  'settings.audioQuality': 'Audio quality',
  'settings.audioQuality.low': 'Low',
  'settings.audioQuality.standard': 'Standard',
  'settings.audioQuality.high': 'High',
  'settings.audioVariety': 'English audio',
  'settings.audioVariety.enGB': 'British English (en-GB)',
  'settings.audioVariety.enUS': 'American English (en-US)',
  'settings.liteMode.auto': 'Auto',
  'settings.liteMode.on': 'On',
  'settings.liteMode.off': 'Off',
  'settings.soundEffects': 'Sound effects',
  'settings.numerals': 'Numerals',
  'settings.numerals.bengali': '০১২৩',
  'settings.numerals.latin': '0123',
  'settings.language.bn': 'বাংলা',
  'settings.language.en': 'English',
  /** TODO(copy): section headers for the grouped settings screen (`04 §6.7`). */
  'settings.section.learning': 'Learning',
  'settings.section.data': 'Data & audio',
  'settings.section.display': 'Appearance',
  'settings.section.feedback': 'Sound & haptics',
  'settings.section.language': 'Language',
  'settings.section.account': 'Account',

  // ── account deletion & export (`03 ON-10`, T-058b) ──────────────────────────
  'account.entry': 'Account & data',
  'account.title': 'Account & data',
  'account.exportTitle': 'Export my data',
  'account.exportLead': 'What is in this file',
  'account.exportAction': 'Export my data',
  'account.section.progress': 'Progress — XP, pearls, streak, lessons, trees, achievements',
  'account.section.cards': 'Cards — words and reviews',
  'account.section.journal': 'Word journal',
  'account.section.notes': 'Notes',
  'account.section.certificates': 'Certificates',
  /** Byte length of the JSON the share sheet carries. */
  'account.exportSize': 'Size {{bytes}} bytes',
  'account.exportShareTitle': 'My data',
  'account.deleteTitle': 'Delete my account',
  'account.deleteBody':
    'Your account and personal details are removed. Your learning history is kept, without your identity. This cannot be undone. This device starts fresh as a new guest.',
  /** `DELETE` is the API's literal (`DeletionRequest`), so it stays Latin in both languages. */
  'account.confirmLabel': 'Type DELETE to confirm',
  'account.reasonLabel': 'Reason (optional)',
  'account.reasonPlaceholder': 'You can say why, in one line',
  'account.reasonCount': '{{count}} / {{max}} characters',
  'account.deleteAction': 'Delete my account',

  // ── a11y ────────────────────────────────────────────────────────────────────
  'a11y.heartsRemaining': '{{count}} hearts remaining',
  'a11y.rank': '{{rank}}, level {{pips}} of {{total}}',
  'a11y.treeStage': 'Tree at stage {{stage}}',
  'a11y.playAudio': 'Play the word',
  'a11y.recordAnswer': 'Say your answer',
  // `03 GM-10` — the 20 v0.1 achievements (T-039). bn descriptions await the I6 read.
  'achievement.locked': 'Locked',
  'achievement.unlocked': 'Achievement unlocked',
  'achievement.unlockedNamed': 'Achievement unlocked, {{title}}',
  'achievement.badgeLabel': '{{title}}. {{status}}',
  'achievement.first-catch.title': 'First Catch',
  'achievement.first-catch.desc': 'Complete your first lesson',
  'achievement.net-full.title': 'Net Full',
  'achievement.net-full.desc': 'Complete 10 lessons',
  'achievement.river-runner.title': 'River Runner',
  'achievement.river-runner.desc': 'Complete 50 lessons',
  'achievement.words-100.title': '100 Words',
  'achievement.words-100.desc': 'Start learning 100 words',
  'achievement.words-500.title': '500 Words',
  'achievement.words-500.desc': 'Start learning 500 words',
  'achievement.words-1000.title': '1,000 Words',
  'achievement.words-1000.desc': 'Start learning 1,000 words',
  'achievement.flawless.title': 'Flawless',
  'achievement.flawless.desc': 'Finish a lesson with no mistakes',
  'achievement.sharp-eye.title': 'Sharp Eye',
  'achievement.sharp-eye.desc': 'Finish 10 lessons with no mistakes',
  'achievement.unit-complete.title': 'Unit Complete',
  'achievement.unit-complete.desc': 'Complete your first unit',
  'achievement.memory-keeper.title': 'Memory Keeper',
  'achievement.memory-keeper.desc': 'Do 500 reviews',
  'achievement.streak-7.title': 'One Week',
  'achievement.streak-7.desc': 'Keep a 7-day streak',
  'achievement.streak-30.title': 'One Month',
  'achievement.streak-30.desc': 'Keep a 30-day streak',
  'achievement.streak-100.title': 'Hundred Days',
  'achievement.streak-100.desc': 'Keep a 100-day streak',
  'achievement.goal-getter.title': 'Goal Getter',
  'achievement.goal-getter.desc': 'Meet your daily goal on 7 days',
  'achievement.first-sprout.title': 'First Sprout',
  'achievement.first-sprout.desc': 'Add the first word to your tree',
  'achievement.growing-tall.title': 'Growing Tall',
  'achievement.growing-tall.desc': 'Grow a tree to stage 3',
  'achievement.first-tree.title': 'First Tree',
  'achievement.first-tree.desc': 'Grow a tree all the way',
  'achievement.second-chance.title': 'Second Chance',
  'achievement.second-chance.desc': 'Clear 10 items from your Mistake Ledger',
  'achievement.bookworm.title': 'Bookworm',
  'achievement.bookworm.desc': 'Finish 5 reading passages',
  'achievement.grammar-explorer.title': 'Grammar Explorer',
  'achievement.grammar-explorer.desc': 'Practise 10 grammar topics',

  // ── report (`03 AS-6`, `AS-7`) ──────────────────────────────────────────────
  /** TODO(copy) */
  'report.title': 'Report',
  /** TODO(copy) */
  'report.week': 'Week',
  /** TODO(copy) */
  'report.month': 'Month',
  /** TODO(copy) */
  'report.xp': 'XP',
  /** TODO(copy) */
  'report.daysActive': 'Days active',
  /** TODO(copy) */
  'report.lessons': 'Lessons',
  /** TODO(copy) */
  'report.minutes': 'Minutes studied',
  /** TODO(copy) */
  'report.reviews': 'Reviews',
  /** TODO(copy) */
  'report.accuracy': 'Accuracy',
  /** TODO(copy) */
  'report.wordsLearned': 'Words learned',
  /** TODO(copy) */
  'report.wordsMature': 'Words mature',
  /** TODO(copy) */
  'report.streak': 'Streak',
  /** TODO(copy) */
  'report.heatmap': 'Daily XP',
  /** TODO(copy) */
  'report.day': '{{date}}: {{xp}} XP',
  /** TODO(copy) */
  'report.skills': 'Skills',
  /** TODO(copy) */
  'report.skill.grammar': 'Grammar',
  /** TODO(copy) */
  'report.skill.vocabulary': 'Vocabulary',
  /** TODO(copy) */
  'report.skill.listening': 'Listening',
  /** TODO(copy) */
  'report.skill.speaking': 'Speaking',
  /** TODO(copy) */
  'report.skill.reading': 'Reading',
  /** TODO(copy) */
  'report.skill.writing': 'Writing',
  /** TODO(copy) */
  'report.notStarted': '{{skill}}, not started',
  /** TODO(copy): the brief's line. */
  'report.focusNext': 'Focus next on: {{skill}}',
  /** TODO(copy): under the skill chart (P160). */
  'report.radarHint': 'The better you do in a skill, the further out it reaches on the chart.',
  /** TODO(copy): added when some skill has no practice yet; its name is grey (P160). */
  'report.radarNotStarted': 'Grey skills have no practice yet.',
  /** TODO(copy): no skill practised yet (P160). */
  'report.radarEmpty':
    'Your chart fills in as you practise: the better you do in a skill, the further out it reaches.',

  // ── push notifications (`03 NT-1`–`NT-5`, T-055a). TODO(copy): drafts ──────────
  /** TODO(copy) */
  'notify.practice.title': "Today's lesson",
  /** TODO(copy) */
  'notify.practice.body.1': "Got 5 minutes? Finish today's lesson.",
  /** TODO(copy) */
  'notify.practice.body.2': 'Your tree is waiting. One lesson today?',
  /** TODO(copy) */
  'notify.practice.body.3': "Today's English is still to do. One lesson is enough.",
  /** TODO(copy) */
  'notify.streakRisk.title': '{{count}}-day streak',
  /** TODO(copy) */
  'notify.streakRisk.body': 'Five minutes keeps your streak going.',
  /** TODO(copy) */
  'notify.reviewsDue.title': 'Time to review',
  /** TODO(copy) */
  'notify.reviewsDue.body': '{{count}} words are ready to review. It takes a few minutes.',
  /** TODO(copy) */
  'notify.treeStage.title': 'Your tree grew!',
  /** TODO(copy) */
  'notify.treeStage.body': 'Your {{species}} tree reached stage {{stage}}!',
};
