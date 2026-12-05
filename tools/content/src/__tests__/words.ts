import type { WordRecord, WordSense } from '../word.js';

/**
 * Word records shaped exactly as `buildWordRecords` makes them from `03-select` +
 * `04-enrich-ai` output. Enrichment has never run against a real model (T-013, CSQ6),
 * so these fixtures stand in for it; every one passes `wordRecordSchema`.
 */

export interface SenseOpts {
  readonly pos?: WordSense['pos'];
  readonly gloss?: readonly string[];
  readonly examples?: readonly (readonly [string, string])[];
  readonly mnemonic?: WordSense['mnemonic'];
}

export function sense(lemma: string, opts: SenseOpts = {}): WordSense {
  return {
    pos: opts.pos ?? 'noun',
    glossBn: [...(opts.gloss ?? [`${lemma}-গ্লস`])],
    examples: (
      opts.examples ?? [
        [`I see the ${lemma} today.`, 'আমি আজ এটা দেখি।'],
        [`Where is my ${lemma} now?`, 'এটা এখন কোথায়?'],
      ]
    ).map(([en, bn]) => ({ en, bn })),
    collocations: [],
    mnemonic: opts.mnemonic ?? {
      needed: true,
      technique: 'sound_alike',
      candidates: [`${lemma} → এক — মানে`, 'দুই — মানে', 'তিন — মানে'],
    },
    bdErrorNote: null,
  };
}

export interface WordOpts extends SenseOpts {
  readonly rank?: number | null;
  readonly level?: WordRecord['cefrjLevel'];
  readonly packs?: readonly string[];
  readonly senses?: readonly WordSense[];
  readonly review?: WordRecord['review'];
  readonly family?: readonly string[];
}

export function word(lemma: string, opts: WordOpts = {}): WordRecord {
  const rank = opts.rank === undefined ? 100 : opts.rank;
  return {
    lemma,
    pos: [opts.pos ?? 'noun'],
    frequencyRank: rank,
    ngslRank: rank,
    cefrjLevel: opts.level === undefined ? 'A1' : opts.level,
    defSimpleEn: `the meaning of ${lemma}`,
    ipaUs: 'ˈtɛst',
    stressPattern: '1',
    syllabification: null,
    source: 'spine',
    packs: [...(opts.packs ?? [])],
    needsDefinition: false,
    senses: [...(opts.senses ?? [sense(lemma, opts)])],
    wordFamily: [...(opts.family ?? [])],
    review: opts.review ?? null,
  };
}

/**
 * A small bazaar set. `cost` shares দাম with `price` (a synonym trap); `house` is too rare
 * for `price`, `buy` is a verb, `budget` is B1 — none may ever be `price`'s distractor.
 */
export function bazaar(): WordRecord[] {
  return [
    word('price', {
      rank: 100,
      packs: ['01'],
      gloss: ['দাম', 'মূল্য'],
      examples: [
        ['The price of rice is high.', 'চালের দাম বেশি।'],
        ['What is the price today?', 'আজ দাম কত?'],
      ],
    }),
    word('cost', { rank: 98, gloss: ['খরচ', 'দাম'] }),
    word('shop', { rank: 101, packs: ['01'], gloss: ['দোকান'] }),
    word('fish', { rank: 102, packs: ['01'], gloss: ['মাছ'] }),
    word('rice', { rank: 103, packs: ['01'], gloss: ['চাল'] }),
    word('market', { rank: 104, packs: ['01'], gloss: ['বাজার'] }),
    word('money', { rank: 105, gloss: ['টাকা'] }),
    word('road', { rank: 110, gloss: ['রাস্তা'] }),
    word('house', { rank: 500, gloss: ['বাড়ি'] }),
    word('buy', { rank: 100, pos: 'verb', gloss: ['কেনা'] }),
    word('budget', { rank: 100, level: 'B1', gloss: ['বাজেট'] }),
  ];
}
