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

/** `21 §5`: the v0.1 set is 1,100 frequency-spine words, A1 first then A2… */
export const MVP_SPINE_SIZE = 1100;

/** …plus up to 400 from the BD-context packs (`13 §3`), the differentiator. */
export const MVP_BD_SIZE = 400;

/**
 * `21 §5` "priority order if you fall behind": Bazaar (01), Getting around Dhaka (02)
 * and Interview (18) carry units 1–4, so they are read first and are never the ones the
 * 400 cap cuts. The other packs follow in number order.
 */
export const PRIORITY_PACKS: readonly string[] = ['01', '02', '18'];
