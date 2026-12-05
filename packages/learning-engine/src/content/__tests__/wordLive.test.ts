import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { WORD_LIVE } from '../../constants.js';
import {
  WORD_LIVE_GAP_CODES,
  wordLiveGaps,
  type WordLiveExample,
  type WordLiveInput,
  type WordLiveSense,
} from '../wordLive.js';
import type { ContentStatus } from '../workflow.js';

const AUDIO = '00000000-0000-7000-8000-000000000001';

function example(over: Partial<WordLiveExample> = {}): WordLiveExample {
  return { status: 'draft', textBn: 'সে কথা বলতে অনিচ্ছুক ছিল।', audioId: AUDIO, ...over };
}

function sense(over: Partial<WordLiveSense> = {}): WordLiveSense {
  return {
    status: 'draft',
    glossesBn: ['অনিচ্ছুক', 'রাজি নয়'],
    examples: [example(), example()],
    ...over,
  };
}

/** A word that meets every NQ5 item. */
function complete(over: Partial<WordLiveInput> = {}): WordLiveInput {
  return {
    cefr: 'B2',
    band: 'medium',
    ipaUs: 'rɪˈlʌktənt',
    audioGbId: AUDIO,
    audioUsId: null,
    packCount: 1,
    senses: [sense()],
    ...over,
  };
}

describe('wordLiveGaps — 09 §4.1, NQ5', () => {
  it('finds nothing missing in a complete word', () => {
    expect(wordLiveGaps(complete())).toEqual([]);
  });

  it('names every word-level gap, with its path, in a stable order', () => {
    expect(
      wordLiveGaps(
        complete({
          cefr: null,
          band: null,
          ipaUs: '  ',
          audioGbId: null,
          audioUsId: null,
          packCount: 0,
          senses: [],
        }),
      ),
    ).toEqual([
      { path: 'senses', code: 'no_sense' },
      { path: 'ipaUs', code: 'ipa_missing' },
      { path: 'audio', code: 'word_audio_missing' },
      { path: 'cefr', code: 'cefr_missing' },
      { path: 'band', code: 'band_missing' },
      { path: 'packs', code: 'no_pack' },
    ]);
  });

  it('accepts the word audio in either accent column (21 §8: one en_GB voice)', () => {
    expect(wordLiveGaps(complete({ audioGbId: null, audioUsId: AUDIO }))).toEqual([]);
    expect(wordLiveGaps(complete({ audioGbId: AUDIO, audioUsId: null }))).toEqual([]);
  });

  it('needs two glosses per sense: one stored gloss is not enough (DBQ12 (d))', () => {
    expect(wordLiveGaps(complete({ senses: [sense({ glossesBn: ['অনিচ্ছুক'] })] }))).toEqual([
      { path: 'senses.0.glossBn', code: 'too_few_glosses' },
    ]);
    // A blank gloss is not a gloss.
    expect(wordLiveGaps(complete({ senses: [sense({ glossesBn: ['অনিচ্ছুক', ' '] })] }))).toEqual([
      { path: 'senses.0.glossBn', code: 'too_few_glosses' },
    ]);
  });

  it('needs two examples per sense, each with Bangla and audio', () => {
    expect(
      wordLiveGaps(
        complete({
          senses: [
            sense({ examples: [example({ textBn: null, audioId: null })] }),
            sense({ examples: [example(), example({ textBn: '' })] }),
          ],
        }),
      ),
    ).toEqual([
      { path: 'senses.0.examples', code: 'too_few_examples' },
      { path: 'senses.0.examples.0.textBn', code: 'example_bn_missing' },
      { path: 'senses.0.examples.0.audioId', code: 'example_audio_missing' },
      { path: 'senses.1.examples.1.textBn', code: 'example_bn_missing' },
    ]);
  });

  it('ignores archived senses and examples, keeping the indices the editor shows', () => {
    const bare = sense({ glossesBn: [], examples: [] });
    expect(
      wordLiveGaps(
        complete({
          senses: [
            { ...bare, status: 'archived' },
            sense({
              examples: [example({ status: 'archived', textBn: null }), example(), example()],
            }),
          ],
        }),
      ),
    ).toEqual([]);
    // Only archived senses: nothing would go live.
    expect(wordLiveGaps(complete({ senses: [{ ...bare, status: 'archived' }] }))).toEqual([
      { path: 'senses', code: 'no_sense' },
    ]);
    // An archived example does not count toward the two.
    expect(
      wordLiveGaps(
        complete({
          senses: [sense({ examples: [example(), example({ status: 'archived' })] })],
        }),
      ),
    ).toEqual([{ path: 'senses.0.examples', code: 'too_few_examples' }]);
  });
});

// --- properties ---------------------------------------------------------------------

const status = fc.constantFrom<ContentStatus>('draft', 'in_review', 'live', 'archived');
const text = fc.option(fc.constantFrom('', ' ', 'অনিচ্ছুক', 'রাজি নয়'), { nil: null });
const id = fc.option(fc.constant(AUDIO), { nil: null });
const anyExample = fc.record({ status, textBn: text, audioId: id });
const anySense = fc.record({
  status,
  glossesBn: fc.array(fc.constantFrom('', 'অনিচ্ছুক', 'রাজি নয়'), { maxLength: 3 }),
  examples: fc.array(anyExample, { maxLength: 4 }),
});
const anyWord = fc.record({
  cefr: fc.option(fc.constant('B1'), { nil: null }),
  band: fc.option(fc.constant('medium'), { nil: null }),
  ipaUs: text,
  audioGbId: id,
  audioUsId: id,
  packCount: fc.nat({ max: 3 }),
  senses: fc.array(anySense, { maxLength: 3 }),
});

describe('wordLiveGaps — properties', () => {
  it('every gap is a known code with a path, and none repeats', () => {
    fc.assert(
      fc.property(anyWord, (word) => {
        const gaps = wordLiveGaps(word);
        for (const g of gaps) expect(WORD_LIVE_GAP_CODES).toContain(g.code);
        const keys = gaps.map((g) => `${g.path}:${g.code}`);
        expect(new Set(keys).size).toBe(keys.length);
      }),
    );
  });

  it('is empty exactly when every NQ5 item holds (an independent restatement)', () => {
    fc.assert(
      fc.property(anyWord, (word) => {
        const has = (t: string | null): boolean => t !== null && t.trim() !== '';
        const kept = word.senses.filter((s) => s.status !== 'archived');
        const ok =
          kept.length > 0 &&
          kept.every((s) => {
            const ex = s.examples.filter((e) => e.status !== 'archived');
            return (
              s.glossesBn.filter(has).length >= WORD_LIVE.minGlossesPerSense &&
              ex.length >= WORD_LIVE.minExamplesPerSense &&
              ex.every((e) => has(e.textBn) && e.audioId !== null)
            );
          }) &&
          has(word.ipaUs) &&
          (word.audioGbId !== null || word.audioUsId !== null) &&
          word.cefr !== null &&
          word.band !== null &&
          word.packCount >= 1;
        expect(wordLiveGaps(word).length === 0).toBe(ok);
      }),
    );
  });

  it('archiving a sense never adds a gap that sense caused', () => {
    fc.assert(
      fc.property(anyWord, fc.nat(), (word, pick) => {
        const i = word.senses.length === 0 ? -1 : pick % word.senses.length;
        fc.pre(i >= 0 && word.senses.filter((s) => s.status !== 'archived').length > 1);
        const target = word.senses[i];
        fc.pre(target !== undefined && target.status !== 'archived');
        const archived = {
          ...word,
          senses: word.senses.map((s, k) => (k === i ? { ...s, status: 'archived' as const } : s)),
        };
        const after = wordLiveGaps(archived);
        // Nothing about sense i remains, and nothing new appears elsewhere.
        expect(after.some((g) => g.path.startsWith(`senses.${i}.`))).toBe(false);
        const before = new Set(wordLiveGaps(word).map((g) => `${g.path}:${g.code}`));
        for (const g of after) expect(before.has(`${g.path}:${g.code}`)).toBe(true);
      }),
    );
  });

  it('is deterministic: the same word gives the same gaps', () => {
    fc.assert(
      fc.property(anyWord, (word) => {
        expect(wordLiveGaps(word)).toEqual(wordLiveGaps(structuredClone(word)));
      }),
    );
  });
});
