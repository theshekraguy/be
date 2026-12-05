/**
 * Stage 0 downloads. URLs were verified 2026-11-17 (brief).
 * `21 §4` lists a grammar URL that 404s; this is the file that actually resolves.
 * Octanove and the grammar profile are fetched only — not normalised in this task.
 */
export interface Source {
  id: string;
  file: string;
  url: string;
}

export const SOURCES: readonly Source[] = [
  {
    id: 'ngsl-stats',
    file: 'ngsl-1.2-stats.csv',
    url: 'https://newgeneralservicelist.com/s/NGSL_12_stats.csv',
  },
  {
    id: 'ngsl-defs',
    file: 'ngsl-1.2-definitions.xlsx',
    url: 'https://newgeneralservicelist.com/s/NGSL_12_with_English_definitions.xlsx',
  },
  {
    id: 'ngsl-supp',
    file: 'ngsl-supplementary.csv',
    url: 'https://newgeneralservicelist.com/s/SUP_lemmatized.csv',
  },
  {
    id: 'cefrj-vocab',
    file: 'cefrj-vocab-1.5.csv',
    url: 'https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/master/cefrj-vocabulary-profile-1.5.csv',
  },
  {
    id: 'cefrj-grammar',
    file: 'cefrj-grammar.csv',
    url: 'https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/master/cefrj-grammar-profile-20180315.csv',
  },
  {
    id: 'octanove-c1c2',
    file: 'octanove-c1c2-1.0.csv',
    url: 'https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/master/octanove-vocabulary-profile-c1c2-1.0.csv',
  },
  {
    id: 'cmudict',
    file: 'cmudict.dict',
    url: 'https://raw.githubusercontent.com/cmusphinx/cmudict/master/cmudict.dict',
  },
];

export const RAW = {
  ngslStats: 'ngsl-1.2-stats.csv',
  ngslDefs: 'ngsl-1.2-definitions.xlsx',
  ngslSupp: 'ngsl-supplementary.csv',
  cefrjVocab: 'cefrj-vocab-1.5.csv',
  cmudict: 'cmudict.dict',
} as const;

/** Normalised JSONL bases. Reports are `<base>.report.json`. */
export const STAGE_BASE = {
  ngsl: 'ngsl',
  ngslSupp: 'ngsl-supp',
  ngslDefs: 'ngsl-defs',
  cefrj: 'cefrj',
  cmudict: 'cmudict',
  lexicon: 'lexicon',
  mvpWords: 'mvp-words',
} as const;

export const FETCH_REPORT = 'fetch.report.json';
export const JOIN_REPORT = 'join.report.json';
export const SELECT_REPORT = 'select.report.json';

/** `21 §6.1`: AI drafts — never learner-facing until reviewed (I6). Gitignored. */
export const DRAFT_BASE = { enriched: 'enriched', failed: 'failed' } as const;
export const ENRICH_REPORT = 'enrich.report.json';
/** CSQ6 pilot: its own folder under `data/draft/` (gitignored), and the founder's sheet. */
export const PILOT_DIR = 'pilot';
export const PILOT_SHEET = 'review-sheet.md';

/**
 * `21 §3`: stage 7+ output. `data/final/` is where reviewed, committed content lives. It
 * stays gitignored (`*.jsonl`) while every record is unreviewed; the PR whose output
 * first passes `08-validate` un-ignores it (P-row).
 */
export const FINAL_BASE = { exercises: 'exercises', words: 'words' } as const;
/** `05b-export` (CSQ10): how many approved words were written, and which were not. */
export const EXPORT_REPORT = 'export.report.json';
export const GENERATE_REPORT = 'generate-ex.report.json';
export const VALIDATE_REPORT = 'validate.report.json';
