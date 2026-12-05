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

/**
 * `21 §13` CSQ13 (a): a spine word's band-level pack is `<band>-core`, the slug shape of
 * `13 §8` (`beginner-core`) and `02 §6.3` (`medium-core`).
 */
export const BAND_PACK_SUFFIX = '-core';

/**
 * `07-generate-ex` (`09 §5`). Bump on ANY change to what a generator emits for the same
 * input; every generated row records it, like `PROMPT_VERSION` does for enrichment.
 */
export const GENERATOR_VERSION = 'generate-v2';

/**
 * Namespace for the name-based (RFC 9562 v5) ids the generator mints. A fixed value, so
 * the same slug always gives the same exercise, sense and mnemonic id, and `09-load` can
 * upsert on them. Never change it: every id in `data/final/` would change with it.
 */
export const CONTENT_ID_NAMESPACE = '3f0c8c52-6b8e-4f43-9a51-0d4b7d1e2a6c';

/** `09 §5.1`: a distractor's frequency rank is within ±25% of the answer's. */
export const DISTRACTOR_FREQUENCY_TOLERANCE = 0.25;

/** `09 §5`: `mcq_text` is "1 correct + 3 distractors"; `fill_blank` chips use the same count. */
export const MCQ_DISTRACTOR_COUNT = 3;

/** `09 §5`: `match_pairs` is "5 pairs from the same pack". */
export const MATCH_PAIRS_COUNT = 5;

/** `packages/schemas` `TapBuildExercise.tiles`: 2–14 tiles. */
export const TAP_BUILD_MIN_TILES = 2;
export const TAP_BUILD_MAX_TILES = 14;

/** `09 §5`: `word_form` "needs word_family ≥ 2" — two forms besides the headword (CSQ11). */
export const WORD_FORM_MIN_FAMILY = 2;

/** `07 §3.2`: `tap_build` allows up to 3 alternate orders. */
export const TAP_BUILD_MAX_ALTERNATES = 3;

/** `packages/schemas` `ExerciseAnswerKey.alternates`: at most 16. */
export const ANSWER_KEY_MAX_ALTERNATES = 16;

/** The gap marker `FillBlankExercise.template` requires, also used to mask a mnemonic. */
export const BLANK = '___';

/**
 * `09 §5.2` spot-check rates. `tap_build`, `type_translate_en` and `mnemonic_recall` are
 * not in that table; until the founder sets them they get the conservative 100%
 * (P-row, `09 §11` NQ7). TODO(spec): the three unlisted rates.
 */
export const SPOT_CHECK_RATE = {
  mcq_text: 0.05,
  mcq_audio: 0.05,
  match_pairs: 0.05,
  dictation: 0.05,
  fill_blank: 0.1,
  word_form: 0.1,
  error_correct: 1,
  tap_build: 1,
  type_translate_en: 1,
  mnemonic_recall: 1,
} as const;

/**
 * Which Skill Lab each type feeds — `20 §6.1`, the first lab listed for the type.
 * `20 §6.1` says `type_translate_en` feeds "production", which is not a lab; `02 §5.2`
 * lists grammar and vocab, and a gloss-to-word item is vocabulary.
 */
export const EXERCISE_SKILL = {
  mcq_text: 'vocabulary',
  mcq_audio: 'listening',
  match_pairs: 'vocabulary',
  tap_build: 'grammar',
  type_translate_en: 'vocabulary',
  fill_blank: 'grammar',
  word_form: 'grammar',
  dictation: 'listening',
  error_correct: 'grammar',
  mnemonic_recall: 'vocabulary',
} as const;

/** `21 §9`: "every example en is <= 14 words". */
export const EXAMPLE_MAX_WORDS = 14;

/** `21 §9`: "no mnemonic longer than 160 characters" — counted in code points. */
export const MNEMONIC_MAX_CHARS = 160;

/** Findings kept per rule in `validate.report.json`; the counts are always complete. */
export const VALIDATE_SAMPLE_LIMIT = 50;

/**
 * `21 §9`'s forbidden-term scan reads this file in `tools/content/`: one term per line,
 * `#` comments. It does not exist yet — the list is a founder/content decision
 * (`21 §13` CSQ12) — and the rule fails while it is missing or empty.
 */
export const FORBIDDEN_TERMS_FILE = 'forbidden-terms.txt';

/**
 * `04-enrich-ai` on Cloudflare Workers AI (CSQ6, decided 2026-12-05). No doc sets these;
 * they are the adapter's own policy (`CLAUDE.md §10`: timeout, retry, breaker).
 *
 * A word's answer is ~700 tokens (`21 §6.2`); generation of that well inside 90 s is
 * normal, a request still open after it is hung.
 */
export const WORKERS_AI_TIMEOUT_MS = 90_000;

/** One call: the first try plus three retries on 429-capacity, 5xx, 408 or a network fault. */
export const WORKERS_AI_MAX_ATTEMPTS = 4;

/** Backoff 2 s, 4 s, 8 s…; a `Retry-After` header wins, both capped. */
export const WORKERS_AI_BACKOFF_BASE_MS = 2_000;
export const WORKERS_AI_BACKOFF_MAX_MS = 60_000;

/**
 * Consecutive failed calls (each already retried) before the breaker opens. It stays open
 * for the rest of the run: this is a batch script, so "half-open later" is the next run.
 */
export const WORKERS_AI_BREAKER_THRESHOLD = 5;

/**
 * The cap on one answer. Three times `21 §6.2`'s ~700-token average, so a three-sense word
 * fits; a cut-off answer is invalid JSON and earns the usual retry, then quarantine.
 */
export const WORKERS_AI_MAX_COMPLETION_TOKENS = 2_048;

/**
 * Default `--max-requests` for one run. The free plan is 10,000 Neurons a day (reset
 * 00:00 UTC); Gemma 4 26B costs 9,091 Neurons per M input and 27,273 per M output tokens
 * (Cloudflare's pricing page, read 2026-12-05). One word is ~800 input tokens (the `§6`
 * prompt is 3,134 characters) and ~700 output: ≈ 26 Neurons, so ~380 words a day. 350
 * leaves room for retries and the estimate's error. Cloudflare's own daily-limit error
 * stops the run cleanly too; this cap just avoids spending the day's allowance on retries.
 */
export const ENRICH_DEFAULT_MAX_REQUESTS = 350;

/**
 * The pilot sample's seed (CSQ6: a 20-word pilot the founder judges before the batch).
 * Fixed, so the founder and a rerun see the same words. Change it only to draw a new sample.
 */
export const PILOT_SEED = 'csq6-pilot-2026-12-05';
