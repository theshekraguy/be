import { describe, expect, it } from 'vitest';
import type { ForestResponse, Tree } from '@boro/schemas';
import {
  SHARE_CARD_FORBIDDEN_KEYS,
  buildShareCardModel,
  canShareForest,
  englishHeadlineKey,
  type ShareCardModel,
} from '../card';

const TREE: Tree = {
  id: '018f3a2b-0000-7000-8000-0000000000a1',
  species: 'hijol',
  ordinal: 1,
  gp: 40,
  stage: 2,
  within: 0.4,
  vigour: 80,
  startedAt: '2026-03-01T00:00:00.000Z',
  completedAt: null,
  sealed: false,
  wordCount: 12,
};

function forest(over: Partial<ForestResponse> = {}): ForestResponse {
  return {
    forestScore: 10,
    trees: [TREE],
    activeTreeId: TREE.id,
    totalMaturedWords: 12,
    ...over,
  };
}

describe('canShareForest', () => {
  it('is false with zero trees — no share entry', () => {
    expect(canShareForest(forest({ trees: [] }))).toBe(false);
  });

  it('is true once any tree exists', () => {
    expect(canShareForest(forest())).toBe(true);
  });
});

describe('englishHeadlineKey', () => {
  it('uses the singular form for one tree', () => {
    expect(englishHeadlineKey(1)).toBe('forest.share.headlineEnOne');
  });

  it('uses the plural form otherwise', () => {
    expect(englishHeadlineKey(2)).toBe('forest.share.headlineEn');
    expect(englishHeadlineKey(0)).toBe('forest.share.headlineEn');
  });
});

describe('buildShareCardModel', () => {
  it('returns null when there are no trees', () => {
    expect(
      buildShareCardModel({
        forest: forest({ trees: [] }),
        rank: { rank: 1, pips: 1 },
        language: 'bn',
      }),
    ).toBeNull();
  });

  it('defaults to Bangla headline and singular English subline for one tree', () => {
    const model = buildShareCardModel({
      forest: forest(),
      rank: { rank: 2, pips: 3 },
      language: 'bn',
    });
    expect(model).toMatchObject({
      treeCount: 1,
      totalMaturedWords: 12,
      language: 'bn',
      headlineKey: 'forest.share.headlineBn',
      sublineKey: 'forest.share.headlineEnOne',
      wordsLabelKey: 'forest.share.wordsLabelBn',
      showInsignia: true,
      rank: 2,
      pips: 3,
    });
  });

  it('swaps headline and subline when the toggle is English', () => {
    const model = buildShareCardModel({
      forest: forest(),
      rank: null,
      language: 'en',
    });
    expect(model).toMatchObject({
      language: 'en',
      headlineKey: 'forest.share.headlineEnOne',
      sublineKey: 'forest.share.headlineBn',
      wordsLabelKey: 'forest.share.wordsLabelEn',
      showInsignia: false,
      rank: null,
      pips: null,
    });
  });

  it('uses the plural English headline when there are two trees', () => {
    const two = forest({
      trees: [TREE, { ...TREE, id: '018f3a2b-0000-7000-8000-0000000000a2', ordinal: 2 }],
    });
    const bn = buildShareCardModel({ forest: two, rank: null, language: 'bn' });
    const en = buildShareCardModel({ forest: two, rank: null, language: 'en' });
    expect(bn?.sublineKey).toBe('forest.share.headlineEn');
    expect(en?.headlineKey).toBe('forest.share.headlineEn');
  });

  it('omits the insignia when progress rank is missing', () => {
    const model = buildShareCardModel({
      forest: forest(),
      rank: null,
      language: 'bn',
    });
    expect(model?.showInsignia).toBe(false);
    expect(model?.rank).toBeNull();
    expect(model?.pips).toBeNull();
  });

  it('counts trees and clamps a bad matured-word total', () => {
    const two = forest({
      trees: [TREE, { ...TREE, id: '018f3a2b-0000-7000-8000-0000000000a2', ordinal: 2 }],
      totalMaturedWords: Number.NaN,
    });
    const model = buildShareCardModel({ forest: two, rank: null, language: 'bn' });
    expect(model?.treeCount).toBe(2);
    expect(model?.totalMaturedWords).toBe(0);
  });

  it('carries no PII or journal field on the model', () => {
    const model = buildShareCardModel({
      forest: forest(),
      rank: { rank: 4, pips: 5 },
      language: 'bn',
    }) as ShareCardModel;
    const keys = Object.keys(model);
    for (const forbidden of SHARE_CARD_FORBIDDEN_KEYS) {
      expect(keys, forbidden).not.toContain(forbidden);
    }
    // Values must not look like contact PII either.
    for (const value of Object.values(model)) {
      if (typeof value !== 'string') continue;
      expect(value).not.toMatch(/@/);
      expect(value).not.toMatch(/^\+?\d{7,}$/);
    }
  });
});
