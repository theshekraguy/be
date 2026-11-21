import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import { VOCAB_PACK_TYPE_ORDER, type VocabPack } from '@boro/schemas';
import {
  PACK_ROW_ESTIMATE,
  PACK_SECTION_ESTIMATE,
  STATUS_COLORS,
  packListRowKey,
  packListRowSize,
  packListRowType,
  packListRows,
  packProgressLabel,
  packTitle,
  packTypeKey,
  wordPages,
} from '../view';

const bn = createTranslator('bn', true);
const en = createTranslator('en', false);

function pack(over: Partial<VocabPack> & Pick<VocabPack, 'slug' | 'packType'>): VocabPack {
  return {
    band: null,
    icon: null,
    title: { bn: 'শিরোনাম', en: 'Title' },
    wordCount: 10,
    startedCount: 3,
    matureCount: 1,
    ordinal: 2,
    ...over,
  };
}

describe('pack list rows', () => {
  it('groups by VOCAB_PACK_TYPE_ORDER and skips empty types', () => {
    const rows = packListRows([
      pack({ slug: 'a', packType: 'function', ordinal: 1 }),
      pack({ slug: 'b', packType: 'frequency', ordinal: 1 }),
      pack({ slug: 'c', packType: 'function', ordinal: 2 }),
    ]);
    expect(rows.map(packListRowKey)).toEqual([
      'section:frequency',
      'pack:b',
      'section:function',
      'pack:a',
      'pack:c',
    ]);
    expect(rows.map(packListRowType)).toEqual(['section', 'pack', 'section', 'pack', 'pack']);
    expect(packListRowSize(rows[0]!)).toBe(PACK_SECTION_ESTIMATE);
    expect(packListRowSize(rows[1]!)).toBe(PACK_ROW_ESTIMATE);
  });

  it('covers every pack type key', () => {
    for (const type of VOCAB_PACK_TYPE_ORDER) {
      expect(bn.t(packTypeKey(type)).length).toBeGreaterThan(0);
      expect(en.t(packTypeKey(type)).length).toBeGreaterThan(0);
    }
  });
});

describe('pack title and progress', () => {
  it('uses the localised title when present, else Pack + ordinal', () => {
    const titled = pack({ slug: 't', packType: 'exam' });
    expect(packTitle(titled, 'bn', bn)).toBe('শিরোনাম');
    expect(packTitle(titled, 'en', en)).toBe('Title');
    const bare = pack({ slug: 'x', packType: 'exam', title: null, ordinal: 4 });
    expect(packTitle(bare, 'bn', bn)).toBe('প্যাক ৪');
    expect(packTitle(bare, 'en', en)).toBe('Pack 4');
  });

  it('formats progress as started/total', () => {
    expect(
      packProgressLabel(pack({ slug: 'p', packType: 'exam', startedCount: 2, wordCount: 5 }), bn),
    ).toBe('অগ্রগতি ২/৫');
  });
});

describe('status colours stay on semantic tokens', () => {
  it('maps each status to fill + text tokens', () => {
    expect(STATUS_COLORS.new.fill).toBe('bg/surface-sunken');
    expect(STATUS_COLORS.learning.fill).toBe('brand/tint');
    expect(STATUS_COLORS.mature.fill).toBe('success/tint');
  });
});

describe('wordPages', () => {
  it('flattens pages in fetch order', () => {
    expect(
      wordPages([{ data: [{ wordId: '1' } as never] }, { data: [{ wordId: '2' } as never] }]).map(
        (w) => w.wordId,
      ),
    ).toEqual(['1', '2']);
  });
});
