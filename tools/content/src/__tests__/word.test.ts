import { describe, expect, it } from 'vitest';
import { PROMPT_VERSION, type EnrichedRow } from '../enrich.js';
import type { SelectedWord } from '../schema.js';
import { contentUuid, inSample, seededRng, shuffled, uuidV5 } from '../seeded.js';
import { bandOf, buildWordRecords, wordRecordSchema } from '../word.js';
import { sense, word } from './words.js';

function selected(lemma: string): SelectedWord {
  const { senses: _senses, wordFamily: _family, review: _review, ...rest } = word(lemma);
  return rest;
}

function enriched(lemma: string, promptVersion = PROMPT_VERSION): EnrichedRow {
  return {
    lemma,
    senses: [sense(lemma)],
    wordFamily: [`${lemma}s (noun)`],
    model: 'test-model',
    promptVersion,
    timestamp: '2026-12-04T00:00:00.000Z',
    inputTokens: 1,
    outputTokens: 1,
  };
}

describe('buildWordRecords', () => {
  it('joins by lemma at the current prompt version, sorted, unreviewed', () => {
    const { records, report } = buildWordRecords(
      [selected('tea'), selected('bus'), selected('rice')],
      [enriched('tea'), enriched('bus'), enriched('rice', 'enrich-v0'), enriched('gone')],
    );
    expect(records.map((r) => r.lemma)).toEqual(['bus', 'tea']);
    expect(records.every((r) => r.review === null)).toBe(true);
    expect(records.map((r) => r.wordFamily)).toEqual([['buss (noun)'], ['teas (noun)']]);
    expect(report).toEqual({
      selected: 3,
      records: 2,
      notEnriched: 1,
      stalePromptVersion: 1,
      enrichedNotSelected: 1,
    });
    for (const r of records) expect(wordRecordSchema.safeParse(r).success).toBe(true);
  });
});

describe('wordRecordSchema', () => {
  const at = '2026-12-04T00:00:00.000Z';

  it('needs one pick per sense, each naming a real candidate', () => {
    expect(
      wordRecordSchema.safeParse(word('tea', { review: { reviewedAt: at, mnemonicPicks: [2] } }))
        .success,
    ).toBe(true);
    expect(
      wordRecordSchema.safeParse(word('tea', { review: { reviewedAt: at, mnemonicPicks: [] } }))
        .success,
    ).toBe(false);
    expect(
      wordRecordSchema.safeParse(word('tea', { review: { reviewedAt: at, mnemonicPicks: [3] } }))
        .success,
    ).toBe(false);
  });
});

describe('bandOf', () => {
  it('maps CEFR to the three bands (02 §2.1)', () => {
    expect(['A1', 'A2', 'B1', 'B2', 'C1', 'C2', null].map(bandOf)).toEqual([
      'beginner',
      'beginner',
      'medium',
      'medium',
      'advanced',
      'advanced',
      null,
    ]);
  });
});

describe('seeded helpers', () => {
  it('uuidV5 matches the RFC 9562 test vector', () => {
    // RFC 9562 Appendix A.4: DNS namespace, "www.example.com".
    expect(uuidV5('6ba7b810-9dad-11d1-80b4-00c04fd430c8', 'www.example.com')).toBe(
      '2ed6657d-e927-568b-95e1-2665a8aea6a2',
    );
    expect(contentUuid('a')).toBe(contentUuid('a'));
    expect(contentUuid('a')).not.toBe(contentUuid('b'));
  });

  it('the rng and shuffle repeat for the same key and differ for another', () => {
    const items = Array.from({ length: 20 }, (_, i) => i);
    expect(shuffled(items, seededRng('k'))).toEqual(shuffled(items, seededRng('k')));
    expect(shuffled(items, seededRng('k'))).not.toEqual(shuffled(items, seededRng('j')));
    expect([...shuffled(items, seededRng('k'))].sort((a, b) => a - b)).toEqual(items);
  });

  it('inSample takes everything at rate 1 and roughly the rate otherwise', () => {
    expect(inSample('x', 1)).toBe(true);
    const hits = Array.from({ length: 2000 }, (_, i) => inSample(`s${i}`, 0.1)).filter(Boolean);
    expect(hits.length).toBeGreaterThan(140);
    expect(hits.length).toBeLessThan(260);
  });
});
