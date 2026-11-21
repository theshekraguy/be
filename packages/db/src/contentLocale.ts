/**
 * The `translations.locale` values for learner content (`06 §2`: `'bn-BD'`, `'en'`).
 *
 * One place, because the readers drifted: path, forest and quests read `'bn'` while
 * explanations read `'bn-BD'`, so a gloss written once showed on one screen and not
 * the other (`24 §6`). Every read and every seed of content text uses these.
 * The app's UI locale (`'bn' | 'en'`) is a different thing and stays as it is.
 */
export const CONTENT_LOCALE = { bn: 'bn-BD', en: 'en' } as const;

/** Both content locales, Bangla first — the I1 pair a learner-visible text needs. */
export const CONTENT_LOCALES = [CONTENT_LOCALE.bn, CONTENT_LOCALE.en] as const;
