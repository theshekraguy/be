import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PROMPT_VERSION, type EnrichedRow } from '../enrich.js';
import { pickPilot, renderReviewSheet } from '../pilot.js';
import type { SelectedWord } from '../schema.js';

function word(
  lemma: string,
  source: SelectedWord['source'],
  level: SelectedWord['cefrjLevel'],
  packs: string[],
  def: string | null = 'a meaning',
): SelectedWord {
  return {
    lemma,
    pos: ['noun'],
    frequencyRank: 1,
    ngslRank: 1,
    cefrjLevel: level,
    defSimpleEn: def,
    ipaUs: null,
    stressPattern: null,
    syllabification: null,
    source,
    packs,
    needsDefinition: def === null,
  };
}

/** 1,100 spine words (A1 then A2) and 400 BD words over 18 packs, like `21 §5`. */
const WORDS: SelectedWord[] = [
  ...Array.from({ length: 550 }, (_, i) => word(`a1w${i}`, 'spine', 'A1', ['beginner-core'])),
  ...Array.from({ length: 550 }, (_, i) => word(`a2w${i}`, 'spine', 'A2', ['beginner-core'])),
  ...Array.from({ length: 400 }, (_, i) =>
    word(
      `bd${i}`,
      'bd',
      i % 4 === 0 ? null : 'A2',
      [`${String((i % 18) + 1).padStart(2, '0')}-pack`],
      i % 50 === 0 ? null : 'd',
    ),
  ),
];

describe('pickPilot', () => {
  it('is the same 20 words every time, in lemma order, whatever the input order', () => {
    const a = pickPilot(WORDS, 20).map((w) => w.lemma);
    const b = pickPilot([...WORDS].reverse(), 20).map((w) => w.lemma);
    expect(a).toHaveLength(20);
    expect(new Set(a).size).toBe(20);
    expect(b).toEqual(a);
    expect([...a].sort()).toEqual(a);
  });

  it('spreads the sample over the strata in proportion, and over BD packs', () => {
    const sample = pickPilot(WORDS, 20);
    const by = (pred: (w: SelectedWord) => boolean) => sample.filter(pred).length;
    // 1,492 sendable: 550 A1, 550 A2, 296 BD A2, 96 BD no-level → 7.37, 7.37, 3.97, 1.29.
    // Floors give 18; the two left go to the largest remainders (BD A2, then A1 by name).
    expect(by((w) => w.source === 'spine' && w.cefrjLevel === 'A1')).toBe(8);
    expect(by((w) => w.source === 'spine' && w.cefrjLevel === 'A2')).toBe(7);
    expect(by((w) => w.source === 'bd')).toBe(5);
    const bdPacks = new Set(sample.filter((w) => w.source === 'bd').map((w) => w.packs[0]));
    // Each BD stratum round-robins over its packs; two strata may meet on one pack.
    expect(bdPacks.size).toBeGreaterThanOrEqual(4);
  });

  it('never picks a word with no definition (it cannot be sent, CSQ7)', () => {
    expect(pickPilot(WORDS, 200).every((w) => w.defSimpleEn !== null)).toBe(true);
    const tiny = [word('x', 'bd', 'A1', ['01']), word('y', 'bd', 'A1', ['01'], null)];
    expect(pickPilot(tiny, 20).map((w) => w.lemma)).toEqual(['x']);
  });

  it('a different seed draws a different sample', () => {
    expect(pickPilot(WORDS, 20, 'other').map((w) => w.lemma)).not.toEqual(
      pickPilot(WORDS, 20).map((w) => w.lemma),
    );
  });

  it('property: size and membership hold, and order never matters', () => {
    const pool = WORDS.filter((_, i) => i % 7 === 0);
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 60 }), fc.integer(), (size, salt) => {
        const shuffled = [...pool].sort(
          (x, y) =>
            ((x.lemma.length * salt) % 7) - ((y.lemma.length * salt) % 7) ||
            (x.lemma < y.lemma ? -1 : 1),
        );
        const a = pickPilot(pool, size);
        const sendable = pool.filter((w) => w.defSimpleEn !== null).length;
        expect(a).toHaveLength(Math.min(size, sendable));
        expect(pickPilot(shuffled, size)).toEqual(a);
      }),
      { numRuns: 60 },
    );
  });
});

describe('renderReviewSheet', () => {
  const row: EnrichedRow = {
    lemma: 'haggle',
    senses: [
      {
        pos: 'verb',
        glossBn: ['দরদাম করা', 'দাম কষাকষি করা'],
        examples: [
          { en: 'We haggle at the bazaar.', bn: 'আমরা বাজারে দরদাম করি।' },
          { en: 'Do not haggle too long.', bn: 'বেশিক্ষণ দরদাম কোরো না।' },
        ],
        collocations: ['haggle over'],
        mnemonic: { needed: true, technique: 'sound_alike', candidates: ['এক', 'দুই', 'তিন'] },
        bdErrorNote: 'haggle with নয়, haggle over।',
      },
    ],
    wordFamily: ['haggled (verb)'],
    model: '@cf/google/gemma-4-26b-a4b-it',
    provider: 'cloudflare-workers-ai',
    promptVersion: PROMPT_VERSION,
    timestamp: '2026-12-05T00:00:00.000Z',
    inputTokens: 1,
    outputTokens: 1,
  };
  const sample = [
    word('haggle', 'bd', 'B1', ['01-bazaar']),
    word('cheap', 'spine', 'A1', []),
    word('rickshaw', 'bd', null, ['02-dhaka']),
  ];

  it('shows each word, its draft, a failure with its reason, and a word not reached', () => {
    const sheet = renderReviewSheet({
      sample,
      enriched: [row],
      failed: [
        {
          lemma: 'cheap',
          promptVersion: PROMPT_VERSION,
          timestamp: '2026-12-05T00:00:00.000Z',
          reason: 'schema',
          issues: ['senses: too small'],
        },
      ],
      generatedAt: '2026-12-05T01:00:00.000Z',
    });
    expect(sheet).toContain('model @cf/google/gemma-4-26b-a4b-it (cloudflare-workers-ai)');
    expect(sheet).toContain('Words: 3 · enriched 1 · failed 1');
    expect(sheet).toContain('**Sense 1 (verb)** — দরদাম করা / দাম কষাকষি করা');
    expect(sheet).toContain('- We haggle at the bazaar.\n  আমরা বাজারে দরদাম করি।');
    expect(sheet).toContain('- Mnemonic (sound_alike):\n  1. এক\n  2. দুই\n  3. তিন');
    expect(sheet).toContain('- BD error note: haggle with নয়, haggle over।');
    expect(sheet).toContain('Word family: haggled (verb)');
    expect(sheet).toContain('**Failed** (schema: senses: too small).');
    expect(sheet).toContain('*spine · A1 · no pack*');
    expect(sheet).toContain(
      '## rickshaw\n\n*bd · no level · 02-dhaka* — a meaning\n\n**Not enriched**',
    );
  });

  it('marks a pronunciation tip and an empty family, and ignores a stale prompt version', () => {
    const tip = {
      ...row,
      senses: [
        {
          ...row.senses[0]!,
          collocations: [],
          bdErrorNote: null,
          mnemonic: { needed: false, technique: 'direct_map' as const, candidates: ['টিপ'] },
        },
      ],
      wordFamily: [],
    };
    const sheet = renderReviewSheet({
      sample: [sample[0]!, sample[1]!],
      enriched: [tip, { ...row, lemma: 'cheap', promptVersion: 'enrich-v1' }],
      failed: [
        {
          lemma: 'cheap',
          promptVersion: PROMPT_VERSION,
          timestamp: row.timestamp,
          reason: 'call-failed',
          issues: [],
        },
      ],
      generatedAt: 'now',
    });
    expect(sheet).toContain('- Mnemonic (not needed — pronunciation tip):\n  1. টিপ');
    expect(sheet).toContain('Word family: —');
    expect(sheet).not.toContain('Collocations');
    expect(sheet).toContain('**Failed** (call-failed).');
  });

  it('says so when no model answered', () => {
    expect(
      renderReviewSheet({ sample: [], enriched: [], failed: [], generatedAt: 'now' }),
    ).toContain('model none answered');
  });
});
