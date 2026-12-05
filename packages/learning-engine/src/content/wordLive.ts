import { WORD_LIVE } from '../constants.js';
import type { ContentStatus } from './workflow.js';

/**
 * Whether a word meets `09 §4.1`'s definition of live — NQ5, decided 2026-12-05 by the
 * founder: the word editor's approve checks it and refuses with what is missing.
 *
 * Ring 1, pure. The checked items are the ones NQ5 names, read as `21 §9` (the MVP's
 * blocking `08-validate`) reads them, because `20`–`23` win for MVP work (`24 §5` P136):
 *
 *   - at least one sense (`§4.1` item 1; without it every per-sense rule is vacuous);
 *   - per sense, at least `WORD_LIVE.minGlossesPerSense` Bangla glosses and
 *     `minExamplesPerSense` examples, every example with its Bangla translation;
 *   - US IPA (`21 §9`: "ipaUs present" — the MVP's only IPA source is CMUdict);
 *   - audio for the word (either accent column: `21 §8` uses one en_GB voice) and for
 *     every example;
 *   - CEFR and band;
 *   - at least one pack.
 *
 * Only what approve would make live is checked: an archived sense or example stays
 * archived, so it neither counts nor needs anything. `§4.1`'s mnemonic, provenance and
 * not-the-author items are not checked here (NQ5 does not name them; DBQ12 (b)).
 *
 * Every gap carries a `path` into the editor's word (`senses.{i}…`, indices of the
 * senses and examples as given, archived ones included) and a stable `code`. No prose:
 * the client words it.
 */

export const WORD_LIVE_GAP_CODES = [
  'no_sense',
  'too_few_glosses',
  'too_few_examples',
  'example_bn_missing',
  'example_audio_missing',
  'ipa_missing',
  'word_audio_missing',
  'cefr_missing',
  'band_missing',
  'no_pack',
] as const;
export type WordLiveGapCode = (typeof WORD_LIVE_GAP_CODES)[number];

export interface WordLiveGap {
  readonly path: string;
  readonly code: WordLiveGapCode;
}

export interface WordLiveExample {
  readonly status: ContentStatus;
  readonly textBn: string | null;
  readonly audioId: string | null;
}

export interface WordLiveSense {
  readonly status: ContentStatus;
  /**
   * The sense's Bangla glosses, as stored. `translations` holds ONE `gloss` per sense
   * today (`06` DBQ12 (d), open), so this is at most one long and the two-gloss rule
   * fails until (d) is decided — the same truth `05b-export` hands `08-validate`.
   */
  readonly glossesBn: readonly string[];
  readonly examples: readonly WordLiveExample[];
}

export interface WordLiveInput {
  readonly cefr: string | null;
  readonly band: string | null;
  readonly ipaUs: string | null;
  readonly audioGbId: string | null;
  readonly audioUsId: string | null;
  readonly packCount: number;
  readonly senses: readonly WordLiveSense[];
}

function present(text: string | null): boolean {
  return text !== null && text.trim().length > 0;
}

/** What keeps this word from going live, in a stable order; empty when nothing does. */
export function wordLiveGaps(word: WordLiveInput): WordLiveGap[] {
  const gaps: WordLiveGap[] = [];
  const kept = word.senses
    .map((sense, i) => ({ sense, i }))
    .filter(({ sense }) => sense.status !== 'archived');
  if (kept.length === 0) gaps.push({ path: 'senses', code: 'no_sense' });

  for (const { sense, i } of kept) {
    const glosses = sense.glossesBn.filter((g) => present(g)).length;
    if (glosses < WORD_LIVE.minGlossesPerSense) {
      gaps.push({ path: `senses.${i}.glossBn`, code: 'too_few_glosses' });
    }
    const examples = sense.examples
      .map((example, j) => ({ example, j }))
      .filter(({ example }) => example.status !== 'archived');
    if (examples.length < WORD_LIVE.minExamplesPerSense) {
      gaps.push({ path: `senses.${i}.examples`, code: 'too_few_examples' });
    }
    for (const { example, j } of examples) {
      if (!present(example.textBn)) {
        gaps.push({ path: `senses.${i}.examples.${j}.textBn`, code: 'example_bn_missing' });
      }
      if (example.audioId === null) {
        gaps.push({ path: `senses.${i}.examples.${j}.audioId`, code: 'example_audio_missing' });
      }
    }
  }

  if (!present(word.ipaUs)) gaps.push({ path: 'ipaUs', code: 'ipa_missing' });
  if (word.audioGbId === null && word.audioUsId === null) {
    gaps.push({ path: 'audio', code: 'word_audio_missing' });
  }
  if (word.cefr === null) gaps.push({ path: 'cefr', code: 'cefr_missing' });
  if (word.band === null) gaps.push({ path: 'band', code: 'band_missing' });
  if (word.packCount < 1) gaps.push({ path: 'packs', code: 'no_pack' });
  return gaps;
}
