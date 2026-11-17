/**
 * The brief requires a per-request timeout but not its length. CMUdict is a few
 * megabytes on a CDN; two minutes fails a hung connection instead of waiting forever.
 */
export const REQUEST_TIMEOUT_MS = 120_000;

/**
 * `21 §4`: an NGSL → CEFR-J unmatched rate above this means the normalisation is
 * wrong, not the sources. Exactly 15% does not warn — the doc says "over ~15%".
 */
export const NGSL_CEFRJ_UNMATCHED_THRESHOLD = 0.15;

/** First 50 unmatched lemmas of each kind, per the brief. */
export const UNMATCHED_SAMPLE_LIMIT = 50;

/** Stable machine code. The report is for us, not a learner (I1). */
export const NGSL_CEFRJ_UNMATCHED_WARNING = 'ngsl-cefrj-unmatched-above-threshold';

/** Suffix for a download or write that is not yet the real file. */
export const PARTIAL_SUFFIX = '.partial';
