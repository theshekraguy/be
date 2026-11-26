import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import { layout, space, typography } from '@boro/tokens';
import {
  FOREST_QUERY_KEY,
  JOURNAL_ROW_ESTIMATE,
  JOURNAL_ROW_TAG_ESTIMATE,
  SHEET_WORD_COUNT,
  VIGOUR_THRIVING_AT,
  dateRangeLabel as dateRangeOf,
  forestCards as forestCardsOf,
  forestScoreLabel as forestScoreOf,
  forgottenRows,
  journalEntries,
  journalQueryKey,
  journalRowEstimate,
  journalSpeciesKey,
  sheetWords,
  learnedLabel as learnedOf,
  maturedCountLabel as maturedOf,
  singleParam,
  stageLabel as stageOf,
  treeSummary as treeSummaryOf,
  treesByOrdinal,
  vigourKey,
  vigourWord,
  type ForestTreeInput,
  type TreeCardModel,
} from '../view';

const bnDigits = createTranslator('bn', true);
const bnLatin = createTranslator('bn', false);
const en = createTranslator('en', false);

function stageLabel(stage: number): string {
  return stageOf(stage, bnDigits);
}

function forestScoreLabel(score: number): string {
  return forestScoreOf(score, bnDigits);
}

function maturedCountLabel(count: number): string {
  return maturedOf(count, bnDigits);
}

function dateRangeLabel(startedAt: string, completedAt: string | null): string {
  return dateRangeOf(startedAt, completedAt, bnDigits);
}

function learnedLabel(maturedAt: string): string {
  return learnedOf(maturedAt, bnDigits);
}

function forestCards(trees: readonly ForestTreeInput[]): TreeCardModel[] {
  return forestCardsOf(trees, bnDigits);
}

function treeSummary(model: TreeCardModel): string {
  return treeSummaryOf(model, bnDigits);
}

const body = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;
const small = typography['body-s'].lineHeightBn ?? typography['body-s'].lineHeight;
const label = typography['label-s'].lineHeightBn ?? typography['label-s'].lineHeight;

function tree(over: Partial<ForestTreeInput> = {}): ForestTreeInput {
  return {
    id: 't1',
    species: 'hijol',
    ordinal: 1,
    stage: 2,
    wordCount: 14,
    startedAt: '2026-03-22T00:00:00.000Z',
    completedAt: null,
    sealed: false,
    vigour: 80,
    ...over,
  };
}

describe('vigour is a word', () => {
  it('is thriving at the cut and resting below it, including a bad number', () => {
    expect(VIGOUR_THRIVING_AT).toBe(80);
    expect(vigourWord(80)).toBe('thriving');
    expect(vigourWord(100)).toBe('thriving');
    expect(vigourWord(79)).toBe('resting');
    expect(vigourWord(40)).toBe('resting');
    expect(vigourWord(Number.NaN)).toBe('resting');
    expect(vigourWord(Number.POSITIVE_INFINITY)).toBe('resting');
    expect(vigourKey(80)).toBe('forest.vigour.thriving');
    expect(vigourKey(79)).toBe('forest.vigour.resting');
    expect(vigourKey(Number.NaN)).toBe('forest.vigour.resting');
  });
});

describe('labels use Bangla digits and never a negative', () => {
  it('writes the stage as n of the max stage', () => {
    expect(stageLabel(2)).toBe('ধাপ ২ / ৫');
    expect(stageLabel(0)).toBe('ধাপ ০ / ৫');
    expect(stageLabel(2.9)).toBe('ধাপ ২ / ৫');
    expect(stageLabel(-3)).toBe('ধাপ ০ / ৫');
    expect(stageLabel(Number.NaN)).toBe('ধাপ ০ / ৫');
  });

  it('writes the score and the word count, and a bad count as zero', () => {
    expect(forestScoreLabel(14)).toBe('বনের স্কোর ১৪');
    expect(forestScoreLabel(-4)).toBe('বনের স্কোর ০');
    expect(forestScoreLabel(Number.NaN)).toBe('বনের স্কোর ০');
    expect(maturedCountLabel(14)).toBe('১৪টা শব্দ পাকা হয়েছে');
    expect(maturedCountLabel(-1)).toBe(maturedCountLabel(0));
  });

  it('shows a range once the tree has an end, and growing until then', () => {
    expect(dateRangeLabel('2026-03-22T00:00:00.000Z', null)).toBe('বাড়ছে');
    expect(dateRangeLabel('2026-03-22T18:00:00.000Z', '2026-05-05T00:00:00.000Z')).toBe(
      '২২ মার্চ ২০২৬ থেকে ৫ মে ২০২৬',
    );
  });

  it('says when the word was learned', () => {
    expect(learnedLabel('2026-03-22T18:30:00.000Z')).toBe('শেখা ২২ মার্চ ২০২৬');
  });

  it('follows the translator for language and numerals', () => {
    expect(stageOf(2, bnLatin)).toBe('ধাপ 2 / 5');
    expect(stageOf(2, en)).toBe('Stage 2 of 5');
    expect(forestScoreOf(14, en)).toBe('Forest score 14');
    expect(dateRangeOf('2026-03-22T18:00:00.000Z', '2026-05-05T00:00:00.000Z', bnLatin)).toBe(
      '22 মার্চ 2026 থেকে 5 মে 2026',
    );
    expect(dateRangeOf('2026-03-22T18:00:00.000Z', '2026-05-05T00:00:00.000Z', en)).toBe(
      '22 Mar 2026 to 5 May 2026',
    );
    expect(learnedOf('2026-03-22T18:30:00.000Z', en)).toBe('Learned 22 Mar 2026');
  });
});

describe('forestCards', () => {
  it('orders by ordinal, keeps ties, and puts a bad ordinal last', () => {
    const cards = forestCards([
      tree({ id: 'b', ordinal: Number.NaN, species: 'bot' }),
      tree({ id: 'a', ordinal: 2, species: 'koroch' }),
      tree({ id: 'c', ordinal: 1 }),
      tree({ id: 'd', ordinal: 2, species: 'sundari' }),
    ]);
    expect(cards.map((card) => card.id)).toEqual(['c', 'a', 'd', 'b']);
    expect(cards.map((card) => card.speciesKey)).toEqual([
      'forest.species.hijol',
      'forest.species.koroch',
      'forest.species.sundari',
      'forest.species.bot',
    ]);
  });

  it('builds the card the list shows, with no vigour figure', () => {
    const [card] = forestCards([tree()]);
    expect(card).toEqual({
      id: 't1',
      speciesKey: 'forest.species.hijol',
      stageLabel: 'ধাপ ২ / ৫',
      wordCountLabel: '১৪টা শব্দ পাকা হয়েছে',
      dateLabel: 'বাড়ছে',
      statusKey: 'forest.status.active',
      vigourKey: 'forest.vigour.thriving',
    });
    expect(treeSummary(card!)).toBe(
      'হিজল, ধাপ ২ / ৫, ১৪টা শব্দ পাকা হয়েছে, বাড়ছে, সক্রিয়, সতেজ',
    );
    expect(treeSummary(card!)).not.toMatch(/80|৮০/);
  });

  it('seals a finished tree and rests one under the cut, still without the number', () => {
    const [card] = forestCards([
      tree({
        sealed: true,
        vigour: 40,
        wordCount: 3,
        stage: 5,
        completedAt: '2026-05-05T00:00:00.000Z',
      }),
    ]);
    expect(card).toMatchObject({
      statusKey: 'forest.status.sealed',
      vigourKey: 'forest.vigour.resting',
      dateLabel: '২২ মার্চ ২০২৬ থেকে ৫ মে ২০২৬',
      stageLabel: 'ধাপ ৫ / ৫',
    });
    expect(treeSummary(card!)).not.toMatch(/40|৪০/);
    expect(treeSummary(card!)).toContain('সিল করা');
    expect(treeSummary(card!)).toContain('বিশ্রামে');
  });
});

describe('treesByOrdinal', () => {
  it('keeps two unusable ordinals in input order', () => {
    expect(
      treesByOrdinal([
        { id: 'a', ordinal: Number.NaN },
        { id: 'b', ordinal: Number.POSITIVE_INFINITY },
      ]).map((row) => row.id),
    ).toEqual(['a', 'b']);
  });
});

describe('the journal', () => {
  it('keeps page order and does not sort', () => {
    expect(
      journalEntries([
        { data: [{ wordId: 'later' }] },
        { data: [{ wordId: 'earlier' }, { wordId: 'oldest' }] },
      ]).map((row) => row.wordId),
    ).toEqual(['later', 'earlier', 'oldest']);
    expect(journalEntries<{ wordId: string }>([])).toEqual([]);
  });

  it('filters forgotten rows already loaded, and leaves the list alone when off', () => {
    const rows = [
      { wordId: 'a', forgotten: false },
      { wordId: 'b', forgotten: true },
      { wordId: 'c', forgotten: true },
    ];
    expect(forgottenRows(rows, false).map((row) => row.wordId)).toEqual(['a', 'b', 'c']);
    expect(forgottenRows(rows, true).map((row) => row.wordId)).toEqual(['b', 'c']);
    expect(forgottenRows(rows, true)).not.toBe(rows);
    expect(forgottenRows([{ forgotten: false }], true)).toEqual([]);
  });

  it('shares the home query key and keys a journal by its tree', () => {
    expect(FOREST_QUERY_KEY).toEqual(['forest']);
    expect(journalQueryKey('tree-1')).toEqual(['forest', 'journal', 'tree-1']);
  });

  it('names the journal from the forest tree species, else null', () => {
    const forest = {
      trees: [tree({ id: 't-hijol', species: 'hijol' }), tree({ id: 't-bot', species: 'bot' })],
    };
    expect(journalSpeciesKey('t-hijol', forest)).toBe('forest.species.hijol');
    expect(journalSpeciesKey('t-bot', forest)).toBe('forest.species.bot');
    expect(journalSpeciesKey('missing', forest)).toBeNull();
    expect(journalSpeciesKey('t-hijol', undefined)).toBeNull();
    expect(journalSpeciesKey('t-hijol', { trees: [] })).toBeNull();
  });
});

describe('singleParam', () => {
  it('reads a string, the first of a list, and nothing when it is empty', () => {
    expect(singleParam('tree-1')).toBe('tree-1');
    expect(singleParam(['tree-1', 'tree-2'])).toBe('tree-1');
    expect(singleParam(undefined)).toBeNull();
    expect(singleParam('')).toBeNull();
    expect(singleParam([])).toBeNull();
    expect(singleParam([''])).toBeNull();
  });
});

describe('row estimates', () => {
  it('sizes a journal row from its lines, and a forgotten row adds the tag', () => {
    expect(JOURNAL_ROW_ESTIMATE).toBe(
      body * 2 + small + space[2] * 2 + layout.cardPadding * 2 + space[3],
    );
    expect(JOURNAL_ROW_TAG_ESTIMATE).toBe(JOURNAL_ROW_ESTIMATE + label + space[2]);
    expect(journalRowEstimate(false)).toBe(JOURNAL_ROW_ESTIMATE);
    expect(journalRowEstimate(true)).toBe(JOURNAL_ROW_TAG_ESTIMATE);
  });
});

describe('sheetWords', () => {
  it('keeps the newest few in server order and copes with a short journal', () => {
    const rows = Array.from({ length: SHEET_WORD_COUNT + 3 }, (_, i) => ({ id: i }));
    expect(sheetWords(rows).map((row) => row.id)).toEqual(
      Array.from({ length: SHEET_WORD_COUNT }, (_, i) => i),
    );
    expect(sheetWords(rows.slice(0, 2))).toEqual(rows.slice(0, 2));
    expect(sheetWords([])).toEqual([]);
  });
});
