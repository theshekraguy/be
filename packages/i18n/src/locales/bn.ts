/**
 * The Bangla catalogue — the SOURCE OF TRUTH for every learner-visible string.
 *
 * `01 §9` sets the voice: warm, informal-respectful, **তুমি** throughout — never তুই,
 * which reads as disrespectful to an adult learner, and never আপনি, which is too
 * distant for a companion. The mascots may be playful; system messages stay calm.
 *
 * Code-switching is allowed and encouraged where it is what Bangladeshis actually
 * say: XP, level, quiz, exam stay in English rather than being forced into Bangla
 * nobody uses. Streak is written স্ট্রিক, as `03 GM-2` names it — one spelling app-wide.
 *
 * `01 §9` on errors: always **what happened + what to do next**. Never a bare code.
 */
export const bn = {
  // ── brand ───────────────────────────────────────────────────────────────────
  'app.name': 'বড় ইলিশ',
  /**
   * ⚠️ ইংলিশ, NOT ইংরেজি. `04 §1.1.1`: the line carries a double rhyme — ইলিশ/ইংলিশ
   * are near-homophones and বড়/গড়ো rhyme too. ইংরেজি is the correct standard word and
   * a copy editor will want to change it; doing so destroys the pun and the line
   * becomes ordinary. This is a tagline-only exception — everywhere else ইংরেজি is
   * correct, and `nav.*` below uses it.
   */
  'app.tagline': 'ইলিশ করো বড়, ইংলিশ স্কিল গড়ো',

  // ── navigation ──────────────────────────────────────────────────────────────
  'nav.learn': 'শেখো',
  'nav.review': 'রিভিউ',
  'nav.forest': 'বন',
  'nav.profile': 'প্রোফাইল',
  'nav.english': 'ইংরেজি',
  /** The tab bar (`04 §6.6`) — always shown with its icon. */
  'nav.home': 'বাড়ি',
  'nav.me': 'আমি',
  'nav.back': 'ফিরে যাও',
  // ── the app shell (`04 §6.6`–§6.12). TODO(copy): drafts, founder to review ──────
  'lesson.quit': 'পাঠ ছেড়ে যাও',
  'lesson.quitTitle': 'পাঠ ছেড়ে যাবে?',
  'lesson.quitBody': 'এখন পর্যন্ত যা শিখেছ, তা থেকে যাবে।',
  'lesson.quitConfirm': 'ছেড়ে যাও',
  /** The progress bar's run label (`04 §6.9`). Display only — it awards nothing. */
  'lesson.run': '{{count}} টানা!',
  /** The one offline banner (`04 §6.11`). */
  'error.offlineBanner': 'ইন্টারনেট নেই। যা আছে তা-ই দেখাচ্ছি',
  'error.retryShort': 'আবার চেষ্টা',
  'home.today': 'আজ',
  'home.heroPosition': 'পাঠ {{n}} / {{count}}',
  'home.startReview': 'রিভিউ শুরু করো',
  'home.pearls': '{{count}}টা মুক্তা',
  /** Status-chip explainers (`04 §6.12`: every number explains itself). */
  'home.streakExplain':
    'প্রতিদিন অন্তত একটা পাঠ বা রিভিউ করলে স্ট্রিক এক দিন বাড়ে। একদিন বাদ গেলে স্ট্রিক থামে — যা অর্জন করেছ, তার কিছুই কমে না।',
  'home.pearlsExplain': 'পাঠ শেষ করলে আর আজকের কোয়েস্টের সিন্দুক খুললে মুক্তা জমে।',
  'home.rankExplain':
    'তোমার ইলিশ তোমার দক্ষতা দেখায়, XP নয়। পাঠ আর রিভিউতে দক্ষতা বাড়লে ইলিশ বড় হয় — কখনো ছোট হয় না।',
  'me.reportWeek': 'এই সপ্তাহ',
  'me.reportLine': '{{xp}} XP · {{lessons}}টা পাঠ · {{minutes}} মিনিট',
  'me.achievementsCount': '{{count}}টা খোলা',
  'review.hubLedger': 'যেগুলো ভুল হয়েছিল, সেগুলো আবার করে পাকা করো',
  /** TODO(copy): Review hub entry for Vocabulary Lab packs (P76). */
  'review.hubPacks': 'শব্দের প্যাক',
  'review.hubPacksDetail': 'থিম অনুযায়ী শব্দ দেখো',

  // ── vocabulary lab (`03 LB-3`, AQ29) ─────────────────────────────────────────
  /** TODO(copy) */
  'vocab.title': 'শব্দের প্যাক',
  /** TODO(copy): untitled pack fallback — "প্যাক" + ordinal. */
  'vocab.packFallback': 'প্যাক {{n}}',
  /** TODO(copy) */
  'vocab.progress': 'অগ্রগতি {{started}}/{{total}}',
  /** TODO(copy) */
  'vocab.wordCount': '{{count}}টা শব্দ',
  /** TODO(copy) */
  'vocab.empty': 'এখনো কোনো প্যাক নেই। শীঘ্রই আসছে।',
  /** TODO(copy): section headers by pack type. */
  'vocab.type.frequency': 'ঘনত্ব',
  'vocab.type.function': 'কাজের শব্দ',
  'vocab.type.bd_context': 'বাংলাদেশের প্রসঙ্গ',
  'vocab.type.exam': 'পরীক্ষা',
  'vocab.type.collocation': 'কলোকেশন',
  'vocab.type.phrasal': 'ফ্রেজাল ভার্ব',
  /** TODO(copy): status chips. */
  'vocab.status.new': 'নতুন',
  'vocab.status.learning': 'শেখা হচ্ছে',
  'vocab.status.mature': 'পাকা',
  /** TODO(copy) */
  'vocab.definition': 'অর্থ',
  /** TODO(copy): the new-word card's English definition, shown last and small (P158). */
  'vocab.definitionEn': 'ইংরেজিতে সংজ্ঞা',
  /** TODO(copy) */
  'vocab.example': 'উদাহরণ',
  /** TODO(copy) */
  'vocab.mnemonic': 'মনে রাখার উপায়',
  /** TODO(copy): deck study (P114) — the button on a pack's word list. */
  'vocab.study': 'এই প্যাক অনুশীলন করো',
  /** TODO(copy): the label over a word the learner meets for the first time. */
  'vocab.deck.newWord': 'নতুন শব্দ',
  /** TODO(copy): from the new-word card to its exercise. */
  'vocab.deck.practise': 'এবার অনুশীলন',
  /** TODO(copy) */
  'vocab.deck.done': 'প্যাক অনুশীলন শেষ',
  /** TODO(copy): nothing due and nothing new left in this pack. */
  'vocab.deck.empty': 'এই প্যাকে আজ অনুশীলনের কিছু নেই। কাল আবার এসো',
  /** TODO(copy): new words are left, but today's allowance (`07 §2.3`) is spent. */
  'vocab.deck.limitReached': 'আজকের নতুন শব্দ শেখা শেষ। কাল আরও শিখবে',
  /** TODO(copy): every word here is already scheduled (P130). */
  'vocab.deck.scheduled': 'এই শব্দগুলো তুমি এখন শিখছ',
  /** TODO(copy) */
  'vocab.deck.nextReviewToday': 'পরের রিভিউ আজই, একটু পরে',
  /** TODO(copy) */
  'vocab.deck.nextReviewOn': 'পরের রিভিউ: {{date}}',
  /** TODO(copy) */
  'vocab.deck.backToPack': 'প্যাকে ফিরে যাও',

  // ── My Words (নিজের শব্দ, `02 §6.6`, T-046). TODO(copy): drafts, founder to review ──
  /** TODO(copy): Review hub entry (P124). */
  'review.hubMyWords': 'নিজের শব্দ',
  'review.hubMyWordsDetail': 'বাইরে পাওয়া নতুন শব্দ জমিয়ে রাখো',
  'myWords.title': 'নিজের শব্দ',
  /** TODO(copy): the add field's label and hint. */
  'myWords.inputLabel': 'ইংরেজি শব্দ লেখো, বা একটা বাক্য পেস্ট করো',
  'myWords.placeholder': 'যেমন: bazaar',
  'myWords.add': 'যোগ করো',
  /** TODO(copy): a pasted sentence — the learner picks the words to keep. */
  'myWords.pickTitle': 'কোন শব্দগুলো রাখবে?',
  'myWords.pickDone': 'হয়ে গেছে',
  'myWords.pickAllKnown': 'এই বাক্যের সব শব্দ তোমার জানা বা আগেই রাখা আছে',
  'myWords.noWord': 'এখানে কোনো ইংরেজি শব্দ পাইনি',
  'myWords.added': '"{{word}}" যোগ হয়েছে',
  'myWords.already': '"{{word}}" আগেই রাখা আছে',
  /** TODO(copy): queued in the outbox; it syncs on its own (`05 §8.1`). */
  'myWords.queued': '"{{word}}" ফোনে রাখা হলো। নেট এলে যোগ হবে',
  /** TODO(copy): a word we do not have yet (P121). */
  'myWords.state.pending': 'এখনো আমাদের তালিকায় নেই',
  /** `02 §6.6` names this badge: "AI draft — আমরা যাচাই করছি". */
  'myWords.state.aiDraft': 'AI খসড়া — আমরা যাচাই করছি',
  'myWords.state.unavailable': 'এই শব্দটা যোগ করা যাবে না',
  'myWords.remove': 'সরাও',
  'myWords.removeLabel': '"{{word}}" সরাও',
  'myWords.study': 'নিজের শব্দ অনুশীলন করো',
  'myWords.empty': 'এখনো কোনো শব্দ নেই। বাইরে নতুন শব্দ পেলে এখানে লিখে রাখো',
  /** TODO(copy): the My Words deck (P123). */
  'myWords.deck.done': 'অনুশীলন শেষ',
  'myWords.deck.empty': 'আজ অনুশীলনের কিছু নেই। নতুন শব্দ যোগ করো, বা কাল এসো',
  'myWords.deck.back': 'নিজের শব্দে ফিরে যাও',

  // ── Notebook (খাতা, `03 RV-7`, T-047b). TODO(copy): drafts, founder to review ──
  /** TODO(copy): Me entry (P129). */
  'notebook.title': 'খাতা',
  'notebook.entryDetail': 'নিজের ভাষায় নিজের নোট',
  'notebook.new': 'নতুন নোট',
  /** TODO(copy): the search box. */
  'notebook.searchLabel': 'নোটে খোঁজো',
  'notebook.searchPlaceholder': 'যেমন: present perfect',
  'notebook.searchEmpty': 'কোনো নোটে পাওয়া যায়নি',
  /** TODO(copy): offline search reads only this phone's copy (P128). */
  'notebook.searchOffline': 'নেট নেই, তাই শুধু এই ফোনের নোটে খোঁজা হলো',
  'notebook.empty': 'এখনো কোনো নোট নেই। যা শিখছ, নিজের ভাষায় লিখে রাখো',
  'notebook.folderEmpty': 'এই ফোল্ডারে কোনো নোট নেই',
  'notebook.untitled': 'শিরোনাম নেই',
  /** TODO(copy): folders. */
  'notebook.folderAll': 'সব নোট',
  'notebook.folderNone': 'কোনো ফোল্ডারে নয়',
  'notebook.folderNew': 'নতুন ফোল্ডার',
  'notebook.folderName': 'ফোল্ডারের নাম',
  'notebook.folderSave': 'রাখো',
  'notebook.folderRename': 'নাম বদলাও',
  'notebook.folderDelete': 'ফোল্ডার মুছে দাও',
  'notebook.folderDeleteBody': 'ফোল্ডারের নোটগুলো মুছবে না, ফোল্ডারের বাইরে থাকবে',
  'notebook.cancel': 'থাক',
  /** TODO(copy): the editor. */
  'notebook.titleLabel': 'শিরোনাম',
  'notebook.titlePlaceholder': 'শিরোনাম (ইচ্ছা হলে)',
  'notebook.bodyLabel': 'নোট',
  'notebook.bodyPlaceholder': 'এখানে লেখো…',
  /** TODO(copy): the toolbar: each label is drawn in its own style. */
  'notebook.bold': 'মোটা',
  'notebook.italic': 'বাঁকা',
  'notebook.highlight': 'রং',
  'notebook.bullet': 'তালিকা',
  'notebook.folderLabel': 'ফোল্ডার',
  /** TODO(copy): every write is kept on the phone first and synced later (P127). */
  'notebook.saved': 'এই ফোনে রাখা হয়েছে',
  'notebook.saving': 'রাখা হচ্ছে…',
  'notebook.saveFailed': 'রাখা গেল না। আবার লিখে দেখো',
  'notebook.tooLong': 'নোটটা অনেক বড় হয়ে গেছে, একটু ছোট করো',
  'notebook.delete': 'নোট মুছে দাও',
  'notebook.deleteTitle': 'নোটটা মুছে দেবে?',
  'notebook.deleteBody': 'তোমার সব ফোন থেকে নোটটা সরে যাবে',
  /** TODO(copy): a note edited elsewhere whose formatted body has not downloaded yet. */
  'notebook.notDownloaded': 'এই নোটের পুরোটা এখনো ফোনে আসেনি। নেট এলে লেখা যাবে',
  'notebook.notFound': 'নোটটা পাওয়া যায়নি',

  // ── the lesson loop ─────────────────────────────────────────────────────────
  'lesson.start': 'শুরু করো',
  'lesson.continue': 'চালিয়ে যাও',
  'lesson.check': 'মিলিয়ে দেখো',
  'lesson.next': 'পরবর্তী',
  'lesson.skip': 'এখন না',
  'lesson.correct': 'ঠিক আছে!',
  'lesson.correctAnswer': 'সঠিক উত্তর: {{answer}}',
  'lesson.wrong': 'এবার হলো না',
  /** Shown under a miss. `{{answer}}` is the option's text, not its id. */
  /** `07 §3.3`: a typo is CORRECT. The copy must not read as a failure. */
  'lesson.almost': 'প্রায় ঠিক — বানানটা দেখে নাও',
  /** `07 §3.4`: a Bangla spelling variant is correct; note it, never penalise it. */
  'lesson.spellingNote': 'ঠিক আছে। বানানের আরেকটা চল আছে',
  'lesson.explain': 'বুঝিয়ে দাও',
  /** TODO(copy): sheet close — brief T-029b. */
  'lesson.explainGotIt': 'বুঝেছি',
  /** TODO(copy): tier-2 tag on the sheet. */
  'lesson.explainSimpler': 'সহজ করে',
  /** TODO(copy): calm line when the sheet cannot load (404 / network). */
  'lesson.explainLoadError': 'এখন বোঝানো যাচ্ছে না। পাঠ চালিয়ে যাও।',
  'lesson.complete': 'পাঠ শেষ!',
  'lesson.perfect': 'পুরো নির্ভুল!',
  'lesson.xpEarned': '{{xp}} XP পেলে',
  /** Exercise chrome. The item's prompt and options are content, not keys. */
  'lesson.playAudio': 'অডিও শোনো',
  'lesson.audioPlaying': 'অডিও চলছে',
  'lesson.stopAudio': 'অডিও বন্ধ করো',
  'lesson.audioError': 'অডিও চালানো গেল না। আবার চেষ্টা করো',
  /** Dictation plays used, against the item's cap. Counts, so Bangla digits apply (P48). */
  'lesson.replays': '{{n}} / {{max}} বার',
  'lesson.tapWordsInOrder': 'শব্দগুলো ঠিক ক্রমে চাপো',
  'lesson.blank': 'ফাঁকা জায়গা',
  'lesson.typeHere': 'এখানে লেখো',
  /**
   * TODO(copy): `error_correct` (`02 §5.2`). Tap the wrong word, then type the
   * replacement for that span — not the whole sentence.
   */
  'lesson.spanHint': 'ভুল শব্দটা চাপো, তারপর ঠিকটা লেখো',
  /** TODO(copy): the field stays on screen, disabled, until a span is chosen. */
  'lesson.spanPlaceholder': 'ঠিক শব্দটা লেখো',
  'lesson.progress': 'পাঠের অগ্রগতি',
  'lesson.selected': 'নির্বাচিত',
  'lesson.paired': 'জোড়া লেগেছে',
  /** Results after `complete`. Numbers are the server's, never a client guess. */
  'lesson.pearlsEarned': '{{count}} মুক্তা পেলে',
  /** Results celebration (P84): the counted XP, and the reward tiles' labels under their numbers. */
  'lesson.stat.xpValue': '+{{xp}} XP',
  'lesson.stat.pearls': 'মুক্তা',
  'lesson.stat.streak': 'দিনের স্ট্রিক',
  'lesson.stat.gp': 'GP',
  /** The tree grew this lesson but did not reach a new stage. TODO(copy). */
  'lesson.treeGrewLittle': 'তোমার গাছ আরেকটু বাড়ল',
  'lesson.gpEarned': '{{gp}} GP পেলে',
  'lesson.dailyGoal': 'আজকের লক্ষ্য: {{earned}} / {{target}} XP',
  'lesson.goHome': 'বাড়িতে ফেরো',
  /**
   * TODO(copy): draft for the checkpoint block on the results screen (GQ25).
   * The fail line must stay calm — it never says the learner failed.
   */
  'lesson.checkpointHeading': 'ইউনিট চেকপয়েন্ট',
  'lesson.checkpointScore': '{{n}}% প্রথম চেষ্টায় ঠিক',
  'lesson.checkpointPassed': 'পাস! পরের ইউনিট তোমার',
  'lesson.checkpointFirmUp': 'আরেকটু ঝালিয়ে নিই',
  /** A repair lesson with no title in `translations`. `n` is that lesson's ordinal. */
  'lesson.checkpointLesson': 'পাঠ {{n}}',
  /**
   * A queued type this screen cannot draw. There is no skip: dropping it would
   * finish a lesson the server still counts as open (P37).
   */
  'lesson.unsupported': 'এই প্রশ্নটা এখনো খোলে না',

  // ── hearts ──────────────────────────────────────────────────────────────────
  'hearts.remaining': '{{count}}টা হার্ট বাকি',
  'hearts.empty': 'হার্ট শেষ',
  /** `02 §5.4`: the four refill paths, with practice-to-heal offered first. */
  'hearts.refillAt': 'পরের হার্ট {{time}}-এ',
  'hearts.healByPractice': '{{count}}টা রিভিউ করে হার্ট ফিরে পাও',
  'hearts.unlimited': 'আনলিমিটেড হার্ট',

  // ── streak ──────────────────────────────────────────────────────────────────
  'streak.days': '{{count}} দিনের স্ট্রিক',
  'streak.extended': 'স্ট্রিক আরও বাড়ল!',
  /** I4: a break is never framed as loss. The repair window is the message. */
  'streak.atRisk': 'আজকের স্ট্রিক এখনো বাকি',
  'streak.repairAvailable': 'স্ট্রিক ফিরিয়ে আনতে পারো — {{hours}} ঘণ্টা সময় আছে',
  'streak.repairFree': 'এবারের মতো ফ্রি',
  'streak.frozen': 'একটা freeze খরচ হলো',
  'streak.longest': 'সবচেয়ে লম্বা: {{count}} দিন',
  /** Home, when today's action has not landed yet. Quiet — a break is not a loss (I4). */
  'streak.notYetToday': 'আজ এখনো হয়নি',

  // ── the forest ──────────────────────────────────────────────────────────────
  'forest.title': 'পানির নিচের বন',
  'forest.score': 'বনের স্কোর {{score}}',
  'forest.stageUp': 'গাছ বড় হলো!',
  'forest.treeComplete': 'গাছটা পূর্ণ হলো',
  'forest.gpToday': 'আজ {{gp}} GP',
  /** `07 §13.1`: the cap is explained, not hidden — the learner should know why. */
  'forest.gpCapped': 'আজকের GP পূর্ণ হয়ে গেছে। কাল আবার',
  /** I4 / `07 §13.3`: wilt is visual and reversible. Never "dying". */
  'forest.wilting': 'গাছটা একটু নেতিয়ে আছে — ফিরে এলে আবার তাজা হবে',
  'forest.journal': 'শব্দের খাতা',
  'forest.journalEmpty': 'এখনো কোনো শব্দ পাকা হয়নি। রিভিউ চালিয়ে যাও',
  'forest.wordMatured': '{{word}} এখন পাকা — খাতায় উঠে গেল',
  /** `03 §7.2`. The names are the trees, not translations of them. */
  'forest.species.hijol': 'হিজল',
  'forest.species.koroch': 'করচ',
  'forest.species.sundari': 'সুন্দরী',
  'forest.species.bot': 'বট',
  'forest.stageLabel': 'ধাপ {{stage}}',
  'forest.maturedWords': '{{count}}টা শব্দ পাকা হয়েছে',
  /** No active tree yet. */
  'forest.noTree': 'প্রথম পাঠের পর তোমার প্রথম গাছ গজাবে',
  /**
   * `{{total}}` is the engine's max stage. TODO(spec): the brief names the
   * English shape ("stage n of 5") and not this Bangla line.
   */
  'forest.stageOf': 'ধাপ {{stage}} / {{total}}',
  /** TODO(spec): Bangla for the started–completed range. */
  'forest.dateRange': '{{start}} থেকে {{end}}',
  /** No `completedAt` yet. TODO(spec): Bangla for "growing". */
  'forest.growing': 'বাড়ছে',
  /** A finished tree. The journal stays (I4). TODO(spec): Bangla for "sealed". */
  'forest.status.sealed': 'সিল করা',
  /** The tree still growing. TODO(spec): Bangla for "active". */
  'forest.status.active': 'সক্রিয়',
  /** At or above the thriving cut. A word, never the vigour number (I4). */
  'forest.vigour.thriving': 'সতেজ',
  /** Below the cut. Resting — never dying, never a loss (I4). TODO(spec): Bangla. */
  'forest.vigour.resting': 'বিশ্রামে',
  /** TODO(spec): Bangla for "learned {date}". */
  'forest.learned': 'শেখা {{date}}',
  /** The forgotten tag. The brief names both languages. */
  'forest.forgottenTag': 'আবার ঝালাও',
  /**
   * The brief names the English. Bangla addresses তুমি (`01 §9`).
   * TODO(spec): the Bangla line.
   */
  'forest.onlyForgotten': 'শুধু যে শব্দগুলো ভুলে গেছ',
  /**
   * The forgotten filter is on and none of the loaded rows match. Not an error.
   * TODO(spec): the brief says "an empty line" and does not give the words.
   */
  'forest.forgottenNone': 'এখন দেখানো শব্দের মধ্যে ভুলে যাওয়া নেই',
  /** Empty forest scene — `03 §7.7`. */
  'forest.scene.empty': 'আজ পড়া শুরু করলেই বীজ ফুটবে।',
  /** Canvas accessibility summary when the forest has trees. */
  'forest.scene.a11y': '{{count}}টা গাছ। সক্রিয় গাছ ধাপ {{stage}}।',
  /** Canvas accessibility summary when there are no trees yet. */
  'forest.scene.a11yEmpty': 'বন খালি। আজ পড়া শুরু করলেই বীজ ফুটবে।',
  /** The tree sheet's way into the whole journal (P82). TODO(copy). */
  'forest.sheet.allWords': 'সব শব্দ দেখো',
  /** Share entry on the বন tab (`03 §7.8`). Hidden when there are no trees. */
  'forest.share': 'শেয়ার করো',
  /**
   * Share-card Bangla headline (`04 §9`). `{{count}}` is the tree count.
   * TODO(copy): founder may retune the wording.
   */
  'forest.share.headlineBn': 'আমার পানির নিচের বনে {{count}}টি গাছ',
  /**
   * Share-card English headline (used when the sheet language toggle is EN).
   * Singular/plural like `review.dueDay` / `dueDays`. TODO(copy).
   */
  'forest.share.headlineEnOne': '{{count}} tree in my underwater forest',
  'forest.share.headlineEn': '{{count}} trees in my underwater forest',
  /** Matured-words label on the card when the toggle is Bangla. TODO(copy). */
  'forest.share.wordsLabelBn': 'শব্দ শিখেছি',
  /** Matured-words label on the card when the toggle is English. TODO(copy). */
  'forest.share.wordsLabelEn': 'words learned',
  /** Wordmark stand-in until the custom display face lands (DQ1). */
  'forest.share.wordmark': 'বড় ইলিশ',
  /** Marketing domain under the wordmark (`04 §9`). */
  'forest.share.domain': 'boroeilish.com',
  /** Language toggle — Bangla side. */
  'forest.share.langBn': 'বাংলা',
  /** Language toggle — English side. */
  'forest.share.langEn': 'English',
  /**
   * Calm inline failure after capture or share fails. Dismissal is not an error.
   * TODO(copy).
   */
  'forest.share.fail': 'শেয়ার করা যায়নি। আবার চেষ্টা করো',
  /** Screen-reader name for the scaled preview in the sheet. */
  'forest.share.previewA11y': 'শেয়ার কার্ডের প্রিভিউ',

  // ── review ──────────────────────────────────────────────────────────────────
  /** `07 §2.6`: show today's capped set, never the full backlog. */
  'review.todaysSet': 'আজকের {{count}}টা',
  'review.noneDue': 'আজ রিভিউ শেষ',
  'review.nextDue': 'পরের রিভিউ',
  /** Coarse wait until the card is due. `n` rounds up, at least 1, and follows the numeral setting. */
  'review.dueMinutes': '{{n}} মিনিট পরে',
  'review.dueHours': '{{n}} ঘণ্টা পরে',
  'review.dueDay': '{{n}} দিন পরে',
  'review.dueDays': '{{n}} দিন পরে',
  /** The session total on the calm done state. XP stays the loanword (`01 §9`). */
  'review.sessionXp': 'এই সেশনে {{xp}} XP',
  'review.mistakeLedger': 'ভুলের খাতা',
  'review.mistakeGroup': '{{label}} — {{count}}টা',

  // ── mistake ledger (`03 RV-2`, P58) ─────────────────────────────────────────
  /** Home entry and the ledger title. The feature's name is ভুল খাতা (`03 RV-2`). */
  'mistakes.entry': 'ভুল খাতা',
  'mistakes.practise': 'ভুলগুলো অনুশীলন করো',
  'mistakes.yourAnswer': 'তোমার উত্তর: {{answer}}',
  'mistakes.correctAnswer': 'সঠিক: {{answer}}',
  /**
   * Counted corrects against `MISTAKE_LEDGER.resolveAfterCorrects`. Each one is a
   * later local day (P58), so the unit is days.
   */
  'mistakes.progress': '{{done}} / {{total}} দিন',
  'mistakes.empty': 'ভুল এখানে জমা হয়। {{count}}টা আলাদা দিনে ঠিক করলে সেটা খাতা থেকে চলে যায়',
  'mistakes.cleared': 'খাতা থেকে চলে গেছে',
  'mistakes.anotherDay': 'আরেক দিন ঠিক করলে খাতা থেকে চলে যাবে',
  'mistakes.answered': '{{count}}টা উত্তর দিলে',
  'mistakes.correctCount': '{{count}}টা ঠিক',
  'mistakes.clearedCount': '{{count}}টা খাতা থেকে চলে গেছে',
  'mistakes.back': 'খাতায় ফেরো',

  // ── home (`01 §5`) ──────────────────────────────────────────────────────────
  'home.allLessonsDone': 'এখনকার সব পাঠ শেষ',
  'home.nothingDue': 'এখন রিভিউ করার কিছু নেই',
  'home.dueCount': '{{count}}টা রিভিউ বাকি',
  'home.quests': 'আজকের কোয়েস্ট',
  'home.questProgress': 'অগ্রগতি {{progress}} / {{target}}',
  'home.questDone': 'হয়ে গেছে',
  'home.claimChest': 'সিন্দুক খোলো',
  'home.chestOpened': 'সিন্দুক খোলা হয়েছে',
  'home.achievements': 'অর্জন',
  /** TODO(copy) */
  'home.report': 'রিপোর্ট',

  // ── the unit map (`03 PA-1`) ────────────────────────────────────────────────
  'path.see': 'পথ দেখো',
  /** Shown when a unit has no title in `translations` yet. `n` is its ordinal. */
  'path.unit': 'ইউনিট {{n}}',
  /** `x / y done` on a unit header. Numbers stay numbers so Bangla digits apply. */
  'path.done': '{{done}} / {{total}} শেষ',
  /** Spoken on a locked node. The node itself does not open. */
  'path.lockedHint': 'এর আগের পাঠগুলো শেষ করো',
  // TODO(spec): the brief names the jump button and not its words.
  'path.jump': 'এখনকার পাঠে যাও',
  /** Spoken name of a node that has no lesson title. */
  'path.lessonComplete': 'পাঠ শেষ',
  'path.lessonLocked': 'পাঠ এখনো লক',
  // TODO(spec): PA-1 does not say what an empty path shows.
  'path.empty': 'এখনো কোনো পাঠ নেই',

  // ── offline packs (`03 PA-6`, T-031c) ──────────────────────────────────────
  // TODO(spec): PA-6 names the size-before-download step, not its words (P102).
  'offline.download': 'অফলাইনের জন্য নামাও',
  'offline.available': 'অফলাইনে আছে',
  // TODO(spec): the remove-download words are not in the docs (P109).
  'offline.remove': 'ডাউনলোড মুছে দাও',
  'offline.removeTitle': '{{unit}} ফোন থেকে মুছবে?',
  'offline.removeBody': '{{size}} জায়গা খালি হবে। ইন্টারনেট থাকলে পাঠগুলো আগের মতোই চলবে।',
  'offline.removeConfirm': 'মুছে দাও',
  'offline.removeFailed': 'মোছা যায়নি। আবার চেষ্টা করো।',
  'offline.sheetTitle': '{{unit}} নামাবে?',
  'offline.sheetBody': '{{size}}। এই ইউনিটের পাঠগুলো ইন্টারনেট ছাড়াই চলবে।',
  'offline.confirm': 'নামাও',
  'offline.cancel': 'এখন না',
  'offline.sizeKb': '{{n}} কেবি',
  'offline.sizeMb': '{{n}} এমবি',
  'offline.failed': 'নামানো যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করো।',
  'offline.unavailable': 'এই ইউনিট এখনো নামানো যায় না।',
  // TODO(copy): offline download is a Super feature (AQ32, P144). Explanation only —
  // there is no way to buy Super in v0.1, and `08 §2.5` names no offline paywall.
  'offline.superOnlyTitle': 'অফলাইন পাঠ Boro Super-এর অংশ',
  'offline.superOnlyBody':
    'Super থাকলে যেকোনো ইউনিট নামিয়ে ইন্টারনেট ছাড়াই শিখতে পারবে। ইন্টারনেটে সব পাঠ আগের মতোই চলবে।',
  'offline.superOnlyClose': 'বুঝেছি',
  // TODO(spec): the offline end-of-lesson words are not in the docs (P105).
  'lesson.offlineDoneTitle': 'পাঠ শেষ — ফোনে রাখা হলো',
  'lesson.offlineDoneBody': 'ইন্টারনেট ফিরলে তোমার XP আর অগ্রগতি যোগ হবে।',
  // TODO(spec): the spoken suffix for a provisional number is not in the docs (P108).
  'sync.provisional': '{{label}}, এখনো সিঙ্ক হয়নি',

  // ── ranks (`04 §1.2.2`) ─────────────────────────────────────────────────────
  'rank.jatka': 'জাটকা',
  'rank.kishor': 'কিশোর ইলিশ',
  'rank.purno': 'পূর্ণ ইলিশ',
  'rank.boro': 'বড় ইলিশ',

  // ── levels (D10: three bands, CEFR stays internal) ──────────────────────────
  'band.beginner': 'শুরুর ধাপ',
  'band.medium': 'মাঝারি ধাপ',
  'band.advanced': 'উঁচু ধাপ',

  // ── onboarding ──────────────────────────────────────────────────────────────
  'onboarding.welcome': 'চলো শুরু করি',
  'onboarding.whyLearn': 'ইংরেজি কেন শিখতে চাও?',
  'onboarding.reason.exam': 'পরীক্ষার জন্য',
  'onboarding.reason.job': 'চাকরির জন্য',
  'onboarding.reason.ielts': 'IELTS-এর জন্য',
  'onboarding.reason.travel': 'বিদেশ যাওয়া বা ঘোরার জন্য',
  'onboarding.reason.general': 'নিজের জন্য',
  'onboarding.dailyGoal': 'রোজ কতটুকু সময় দিতে পারবে?',
  'onboarding.goal.casual': 'হালকা — {{minutes}} মিনিট · {{xp}} XP',
  'onboarding.goal.regular': 'নিয়মিত — {{minutes}} মিনিট · {{xp}} XP',
  'onboarding.goal.serious': 'সিরিয়াস — {{minutes}} মিনিট · {{xp}} XP',
  'onboarding.goal.intense': 'জোরেশোরে — {{minutes}} মিনিট · {{xp}} XP',
  /** Same word as `lesson.next`. */
  'onboarding.next': 'পরবর্তী',
  'onboarding.done': 'হয়ে গেছে',
  /** TODO(spec): the brief asks for a back affordance and does not name its label. */
  'onboarding.back': 'ফিরে যাও',

  // ── placement (`20 §6.2`: honest about the Beginner ceiling) ─────────────────
  'placement.title': 'তোমার লেভেল দেখে নিই',
  /** TODO(spec): the brief asks for a short line under the title and does not give its words. */
  'placement.intro': 'কয়েকটা প্রশ্ন। না চাইলে শুরুর ধাপ থেকেই শুরু।',
  'placement.start': 'শুরু করি',
  'placement.skip': 'আমি একদম নতুন',
  /** Current item and the form length. Digits follow the numeral setting. */
  'placement.progress': '{{current}}/{{total}}',
  /** `03 ON-4`. */
  'placement.resultHeading': 'তোমার শুরু এখান থেকে',
  'placement.result': 'তুমি {{band}} {{subLevel}}-এ আছ',
  'placement.hitCeiling': 'তুমি এই কোর্সের জন্য তৈরি — Medium লেভেল শীঘ্রই আসছে',

  // ── errors (`01 §9`: what happened + what to do next, always) ───────────────
  'error.offline': 'ইন্টারনেট নেই। যেটুকু নামানো আছে, সেটুকু চালিয়ে যেতে পারো',
  'error.syncPending': 'অগ্রগতি সেভ হবে — ইন্টারনেট এলেই',
  'error.generic': 'কিছু একটা গড়বড় হলো। আরেকবার চেষ্টা করো',
  'error.retry': 'আবার চেষ্টা করো',
  'error.rateLimited': 'একটু দ্রুত হয়ে গেছে। {{seconds}} সেকেন্ড পরে আবার করো',
  'error.sessionExpired': 'আবার লগইন করতে হবে',
  'error.lessonLocked': 'এই পাঠটা এখনো খোলেনি। আগের পাঠ শেষ করো',
  'error.questNotComplete': 'সিন্দুক খুলতে আজকের তিনটা কোয়েস্টই শেষ করো',
  'error.sessionIncomplete': 'পাঠের সব প্রশ্ন এখনো শেষ হয়নি। বাকিগুলো করে নাও',
  'error.outOfHearts': 'হার্ট শেষ। অপেক্ষা করো, বা রিভিউ করে ফিরিয়ে নাও',
  /** TODO(copy): `ENTITLEMENT_REQUIRED` — a feature the learner's plan does not include (AQ32). */
  'error.entitlementRequired': 'এটা Boro Super-এর অংশ। বাকি সব আগের মতোই চালিয়ে যেতে পারো',
  'error.mistakeNotFound': 'এই ভুলটা খাতায় খোলা নেই। অন্য একটা বেছে নাও',
  /** TODO(copy): `NEW_CARD_LIMIT_REACHED` (P114). */
  'error.newCardLimit': 'আজকের নতুন শব্দের সীমা শেষ। কাল আবার চেষ্টা করো',
  /** TODO(copy): `MY_WORD_INVALID` (T-046). */
  'error.myWordInvalid': 'একটা ইংরেজি শব্দ বা ছোট শব্দগুচ্ছ লেখো',
  /** TODO(copy): the shop (T-037) — founder to review. Nothing was charged. */
  'error.insufficientPearls': 'এটা কিনতে আরও মুক্তা লাগবে। পাঠ শেষ করে মুক্তা জমাও',
  /** TODO(copy) */
  'error.cosmeticAlreadyOwned': 'এটা তো তোমার কাছে আগেই আছে। কোনো মুক্তা কাটা হয়নি',
  'error.credentialsInvalid': 'ইমেইল বা পাসওয়ার্ড মিলছে না',
  'error.emailAlreadyRegistered': 'এই ইমেইলে আগেই অ্যাকাউন্ট আছে। লগইন করো',
  /** Speech/writing scoring failed. `20 §4`: never costs a heart, never blocks. */
  'error.unscored': 'এখন মিলিয়ে দেখা গেল না — পরে আবার দেখা হবে। কোনো হার্ট যায়নি',

  // ── loading and empty states (`04 §5.3`: Chingri, never a spinner) ──────────
  'loading.default': 'একটু দাঁড়াও',
  'loading.chingri': 'চিংড়ি খুঁজে দেখছে…',

  // ── settings ────────────────────────────────────────────────────────────────
  'settings.title': 'সেটিংস',
  'settings.language': 'ভাষা',
  'settings.banglaNumerals': 'বাংলা সংখ্যা',
  'settings.dataSaver': 'ডেটা সেভার',
  'settings.liteMode': 'লাইট মোড',
  'settings.haptics': 'কম্পন',
  'settings.reduceMotion': 'নড়াচড়া কমাও',
  'settings.theme': 'থিম',
  'settings.theme.system': 'ফোন যেটা বলে',
  'settings.theme.light': 'আলো',
  'settings.theme.dark': 'অন্ধকার',
  'settings.notifications': 'নোটিফিকেশন',
  'settings.deleteAccount': 'অ্যাকাউন্ট মুছে ফেলো',
  'settings.exportData': 'আমার ডেটা নামাও',
  /**
   * TODO(copy): draft for the settings screen (T-057a, `03 §14`).
   * The goal lines show the engine's XP target. `০১২৩` and `বাংলা` are the
   * option's own writing, not a translation of it.
   */
  'settings.dailyGoal': 'দৈনিক লক্ষ্য',
  'settings.goal.casual': 'হালকা — {{minutes}} মিনিট · {{xp}} XP',
  'settings.goal.regular': 'নিয়মিত — {{minutes}} মিনিট · {{xp}} XP',
  'settings.goal.serious': 'সিরিয়াস — {{minutes}} মিনিট · {{xp}} XP',
  'settings.goal.intense': 'জোরেশোরে — {{minutes}} মিনিট · {{xp}} XP',
  'settings.dataSaver.off': 'বন্ধ',
  'settings.dataSaver.on': 'চালু',
  'settings.dataSaver.wifiOnly': 'শুধু ওয়াই-ফাই',
  'settings.audioQuality': 'অডিওর মান',
  'settings.audioQuality.low': 'কম',
  'settings.audioQuality.standard': 'সাধারণ',
  'settings.audioQuality.high': 'উচ্চ',
  'settings.audioVariety': 'ইংরেজি অডিও',
  'settings.audioVariety.enGB': 'ব্রিটিশ ইংরেজি (en-GB)',
  'settings.audioVariety.enUS': 'মার্কিন ইংরেজি (en-US)',
  'settings.liteMode.auto': 'অটো',
  'settings.liteMode.on': 'চালু',
  'settings.liteMode.off': 'বন্ধ',
  'settings.soundEffects': 'শব্দ',
  'settings.numerals': 'সংখ্যা',
  'settings.numerals.bengali': '০১২৩',
  'settings.numerals.latin': '0123',
  'settings.language.bn': 'বাংলা',
  'settings.language.en': 'English',
  /** TODO(copy): section headers for the grouped settings screen (`04 §6.7`). */
  'settings.section.learning': 'শেখা',
  'settings.section.data': 'ডেটা ও অডিও',
  'settings.section.display': 'চেহারা',
  'settings.section.feedback': 'শব্দ ও কম্পন',
  'settings.section.language': 'ভাষা',
  'settings.section.account': 'অ্যাকাউন্ট',

  // ── account deletion & export (`03 ON-10`, T-058b) ──────────────────────────
  'account.entry': 'অ্যাকাউন্ট ও ডেটা',
  'account.title': 'অ্যাকাউন্ট ও ডেটা',
  'account.exportTitle': 'আমার ডেটা নাও',
  'account.exportLead': 'এই ফাইলে যা যা আছে',
  'account.exportAction': 'আমার ডেটা নাও',
  'account.section.progress': 'অগ্রগতি — XP, মুক্তা, স্ট্রিক, পাঠ, গাছ, অর্জন',
  'account.section.cards': 'কার্ড — শেখা শব্দ আর রিভিউ',
  'account.section.journal': 'শব্দের খাতা',
  'account.section.notes': 'নোট',
  'account.section.certificates': 'সার্টিফিকেট',
  /** Byte length of the JSON the share sheet carries. Bangla digits via `learnerCopy`. */
  'account.exportSize': 'আকার {{bytes}} বাইট',
  'account.exportShareTitle': 'আমার ডেটা',
  'account.deleteTitle': 'অ্যাকাউন্ট মুছে ফেলো',
  'account.deleteBody':
    'অ্যাকাউন্ট আর ব্যক্তিগত তথ্য মুছে যাবে। শেখার ইতিহাস থাকবে, কিন্তু তোমার পরিচয় ছাড়া। এটা আর ফেরানো যাবে না। এই ফোনটা নতুন অতিথি হয়ে শুরু করবে।',
  /** `DELETE` is the API's literal (`DeletionRequest`), so it stays Latin in both languages. */
  'account.confirmLabel': 'নিশ্চিত করতে ঠিক DELETE লিখো',
  'account.reasonLabel': 'কারণ (না দিলেও চলবে)',
  'account.reasonPlaceholder': 'চাইলে এক লাইনে বলো',
  'account.reasonCount': '{{count}} / {{max}} অক্ষর',
  'account.deleteAction': 'অ্যাকাউন্ট মুছে ফেলো',

  // ── a11y labels, which are learner-visible too (`04 §7`) ────────────────────
  'a11y.heartsRemaining': '{{count}}টা হার্ট বাকি আছে',
  /** Spoken name of the hilsha rank. Both counts are numbers so the numeral setting applies (`04 §4.3`). The total is five pips (`07 §4.7`). */
  'a11y.rank': '{{rank}}, লেভেল {{pips}}/{{total}}',
  'a11y.treeStage': 'গাছ {{stage}} নম্বর ধাপে',
  'a11y.playAudio': 'শব্দটা শোনো',
  'a11y.recordAnswer': 'উত্তর বলো',
  // `03 GM-10` — the 20 v0.1 achievements (T-039). bn descriptions await the I6 read.
  'achievement.locked': 'এখনো লক',
  'achievement.unlocked': 'অর্জন খুলেছে',
  /** Spoken with the title, on the toast and on the badge. */
  'achievement.unlockedNamed': 'অর্জন খুলেছে, {{title}}',
  'achievement.badgeLabel': '{{title}} এবং {{status}}',
  'achievement.first-catch.title': 'প্রথম ধরা',
  'achievement.first-catch.desc': 'প্রথম পাঠ শেষ করো',
  'achievement.net-full.title': 'জাল ভরা',
  'achievement.net-full.desc': '10টা পাঠ শেষ করো',
  'achievement.river-runner.title': 'নদীর মাঝি',
  'achievement.river-runner.desc': '50টা পাঠ শেষ করো',
  'achievement.words-100.title': '100 শব্দ',
  'achievement.words-100.desc': '100টা শব্দ শেখা শুরু করো',
  'achievement.words-500.title': '500 শব্দ',
  'achievement.words-500.desc': '500টা শব্দ শেখা শুরু করো',
  'achievement.words-1000.title': '1,000 শব্দ',
  'achievement.words-1000.desc': '1,000টা শব্দ শেখা শুরু করো',
  'achievement.flawless.title': 'নিখুঁত',
  'achievement.flawless.desc': 'একটা পাঠ একটাও ভুল ছাড়া শেষ করো',
  'achievement.sharp-eye.title': 'তীক্ষ্ণ চোখ',
  'achievement.sharp-eye.desc': '10টা পাঠ নিখুঁতভাবে শেষ করো',
  'achievement.unit-complete.title': 'ইউনিট শেষ',
  'achievement.unit-complete.desc': 'প্রথম ইউনিট শেষ করো',
  'achievement.memory-keeper.title': 'স্মৃতির রক্ষক',
  'achievement.memory-keeper.desc': '500টা রিভিউ করো',
  'achievement.streak-7.title': 'এক সপ্তাহ',
  'achievement.streak-7.desc': '7 দিনের স্ট্রিক রাখো',
  'achievement.streak-30.title': 'এক মাস',
  'achievement.streak-30.desc': '30 দিনের স্ট্রিক রাখো',
  'achievement.streak-100.title': 'একশো দিন',
  'achievement.streak-100.desc': '100 দিনের স্ট্রিক রাখো',
  'achievement.goal-getter.title': 'লক্ষ্য পূরণ',
  'achievement.goal-getter.desc': '7 দিন দৈনিক লক্ষ্য পূরণ করো',
  'achievement.first-sprout.title': 'প্রথম অঙ্কুর',
  'achievement.first-sprout.desc': 'তোমার গাছে প্রথম শব্দটা যোগ হোক',
  'achievement.growing-tall.title': 'বেড়ে ওঠা',
  'achievement.growing-tall.desc': 'তোমার গাছকে তৃতীয় ধাপে নিয়ে যাও',
  'achievement.first-tree.title': 'প্রথম গাছ',
  'achievement.first-tree.desc': 'একটা গাছ পুরো বড় করো',
  'achievement.second-chance.title': 'দ্বিতীয় সুযোগ',
  'achievement.second-chance.desc': 'ভুলের খাতা থেকে 10টা শব্দ ঠিক করো',
  'achievement.bookworm.title': 'বইপোকা',
  'achievement.bookworm.desc': '5টা পড়ার লেখা শেষ করো',
  'achievement.grammar-explorer.title': 'ব্যাকরণ অভিযাত্রী',
  'achievement.grammar-explorer.desc': '10টা ব্যাকরণ বিষয় অনুশীলন করো',

  // ── report (`03 AS-6`, `AS-7`) ──────────────────────────────────────────────
  /** TODO(copy) */
  'report.title': 'রিপোর্ট',
  /** TODO(copy) */
  'report.week': 'সপ্তাহ',
  /** TODO(copy) */
  'report.month': 'মাস',
  /** TODO(copy): the total's name is the loanword XP (`01 §9`). */
  'report.xp': 'XP',
  /** TODO(copy) */
  'report.daysActive': 'সক্রিয় দিন',
  /** TODO(copy) */
  'report.lessons': 'পাঠ',
  /** TODO(copy) */
  'report.minutes': 'পড়ার মিনিট',
  /** TODO(copy) */
  'report.reviews': 'রিভিউ',
  /** TODO(copy) */
  'report.accuracy': 'নির্ভুলতা',
  /** TODO(copy) */
  'report.wordsLearned': 'নতুন শব্দ',
  /** TODO(copy) */
  'report.wordsMature': 'পাকা শব্দ',
  /** TODO(copy) */
  'report.streak': 'স্ট্রিক',
  /** TODO(copy) */
  'report.heatmap': 'দৈনিক XP',
  /** TODO(copy) */
  'report.day': '{{date}}-এ {{xp}} XP',
  /** TODO(copy) */
  'report.skills': 'দক্ষতা',
  /** TODO(copy) */
  'report.skill.grammar': 'ব্যাকরণ',
  /** TODO(copy) */
  'report.skill.vocabulary': 'শব্দভাণ্ডার',
  /** TODO(copy) */
  'report.skill.listening': 'শোনা',
  /** TODO(copy) */
  'report.skill.speaking': 'বলা',
  /** TODO(copy) */
  'report.skill.reading': 'পড়া',
  /** TODO(copy) */
  'report.skill.writing': 'লেখা',
  /** TODO(copy) */
  'report.notStarted': '{{skill}}, এখনো শুরু হয়নি',
  /** TODO(copy): the brief's line. */
  'report.focusNext': 'এরপর এটায় মন দাও: {{skill}}',
  /** TODO(copy): under the skill chart (P160). */
  'report.radarHint': 'যে দক্ষতায় যত ভালো করবে, চার্টে সেটা তত বাইরের দিকে যাবে।',
  /** TODO(copy): added when some skill has no practice yet; its name is grey (P160). */
  'report.radarNotStarted': 'ধূসর দক্ষতাগুলো এখনো অনুশীলন হয়নি।',
  /** TODO(copy): no skill practised yet (P160). */
  'report.radarEmpty':
    'অনুশীলন শুরু করলে চার্ট ভরে উঠবে: যে দক্ষতায় যত ভালো করবে, সেটা তত বাইরের দিকে যাবে।',

  // ── push notifications (`03 NT-1`–`NT-5`, `05 §12`, T-055a) ──────────────────
  // Rendered by the SERVER (a push is shown by the OS, not the app), from these keys
  // only, in the learner's locale and numerals. Never a word from the learner's notes,
  // journal or mistakes — a push can sit on a lock screen (I10, AQ37).
  // TODO(copy): every line below is a draft for the founder to review.
  /** `03 NT-1`. TODO(copy): `NT-1` asks for a pool of ≥ 25 rotating variants; 3 drafted. */
  'notify.practice.title': 'আজকের পাঠ',
  /** TODO(copy) */
  'notify.practice.body.1': '5 মিনিট হাতে আছে? আজকের পাঠটা সেরে ফেলো।',
  /** TODO(copy) */
  'notify.practice.body.2': 'তোমার গাছ অপেক্ষা করছে — আজ একটা পাঠ হয়ে যাক?',
  /** TODO(copy) */
  'notify.practice.body.3': 'আজকের ইংরেজিটুকু এখনো বাকি। একটা পাঠেই হয়ে যাবে।',
  /** `03 NT-2`: never shaming, never loss framing (I4). TODO(copy) */
  'notify.streakRisk.title': '{{count}} দিনের স্ট্রিক',
  /** `03 NT-2`'s own example line. TODO(copy) */
  'notify.streakRisk.body': '5 মিনিট পেলে স্ট্রিক বাঁচে।',
  /** `03 NT-4`. TODO(copy) */
  'notify.reviewsDue.title': 'রিভিউয়ের সময়',
  /** TODO(copy) */
  'notify.reviewsDue.body': '{{count}}টা শব্দ রিভিউয়ের অপেক্ষায়। কয়েক মিনিটেই হয়ে যাবে।',
  /** `03 NT-5`. TODO(copy): no stage names exist yet, so the stage is a number. */
  'notify.treeStage.title': 'গাছ বড় হলো!',
  /** TODO(copy) */
  'notify.treeStage.body': 'তোমার {{species}} গাছ এখন ধাপ {{stage}}-এ পৌঁছেছে!',
} as const;

export type BnKey = keyof typeof bn;
