/**
 * Vocabulary Lab pack browser and pack words — plain data. Screens render.
 *
 * Pack types stay in `VOCAB_PACK_TYPE_ORDER`. Untitled packs use the generic
 * "Pack N" fallback — never a humanised slug (AQ29).
 */
import type { BnKey, Translator } from '@boro/i18n';
import {
  VOCAB_PACK_TYPE_ORDER,
  type PackWordStatus,
  type VocabPack,
  type VocabPackType,
  type VocabPackWord,
} from '@boro/schemas';
import { layout, space, typography } from '@boro/tokens';
import { learnerCopy } from '../copy';

export const VOCAB_PACKS_QUERY_KEY = ['vocab', 'packs'] as const;

export function vocabPackQueryKey(slug: string): readonly ['vocab', 'pack', string] {
  return ['vocab', 'pack', slug];
}

const BODY_M = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;
const BODY_S = typography['body-s'].lineHeightBn ?? typography['body-s'].lineHeight;
const TITLE_S = typography['title-s'].lineHeightBn ?? typography['title-s'].lineHeight;
const LABEL_S = typography['label-s'].lineHeightBn ?? typography['label-s'].lineHeight;

/** FlashList stand-in for a pack row (title + progress). */
export const PACK_ROW_ESTIMATE = BODY_M + BODY_S + space[2] + layout.minTouchTarget;

/** Section header height for a pack-type group. */
export const PACK_SECTION_ESTIMATE = TITLE_S + space[3] * 2;

/** Word row: lemma, IPA, gloss, status chip. */
export const WORD_ROW_ESTIMATE =
  BODY_M + BODY_S * 2 + LABEL_S + space[2] * 3 + layout.cardPadding * 2 + space[3];

const TYPE_KEY = {
  frequency: 'vocab.type.frequency',
  function: 'vocab.type.function',
  bd_context: 'vocab.type.bd_context',
  exam: 'vocab.type.exam',
  collocation: 'vocab.type.collocation',
  phrasal: 'vocab.type.phrasal',
} as const satisfies Record<VocabPackType, BnKey>;

const STATUS_KEY = {
  new: 'vocab.status.new',
  learning: 'vocab.status.learning',
  mature: 'vocab.status.mature',
} as const satisfies Record<PackWordStatus, BnKey>;

/** Chip colours from semantic tokens only (R5). */
export const STATUS_COLORS = {
  new: { fill: 'bg/surface-sunken', text: 'text/secondary' },
  learning: { fill: 'brand/tint', text: 'brand/text' },
  mature: { fill: 'success/tint', text: 'success/text' },
} as const satisfies Record<
  PackWordStatus,
  {
    readonly fill: 'bg/surface-sunken' | 'brand/tint' | 'success/tint';
    readonly text: 'text/secondary' | 'brand/text' | 'success/text';
  }
>;

export function packTypeKey(type: VocabPackType): BnKey {
  return TYPE_KEY[type];
}

export function packStatusKey(status: PackWordStatus): BnKey {
  return STATUS_KEY[status];
}

export function packTitle(pack: VocabPack, locale: 'bn' | 'en', copy: Translator): string {
  if (pack.title !== null) return locale === 'bn' ? pack.title.bn : pack.title.en;
  return learnerCopy(copy, 'vocab.packFallback', { n: pack.ordinal });
}

export function packProgressLabel(pack: VocabPack, copy: Translator): string {
  return learnerCopy(copy, 'vocab.progress', {
    started: pack.startedCount,
    total: pack.wordCount,
  });
}

export function packWordCountLabel(count: number, copy: Translator): string {
  return learnerCopy(copy, 'vocab.wordCount', { count });
}

export type PackListRow =
  | { readonly kind: 'section'; readonly packType: VocabPackType }
  | { readonly kind: 'pack'; readonly pack: VocabPack };

/** Groups packs by type in `VOCAB_PACK_TYPE_ORDER`, skipping empty types. */
export function packListRows(packs: readonly VocabPack[]): PackListRow[] {
  const byType = new Map<VocabPackType, VocabPack[]>();
  for (const type of VOCAB_PACK_TYPE_ORDER) byType.set(type, []);
  for (const pack of packs) {
    const list = byType.get(pack.packType);
    if (list !== undefined) list.push(pack);
  }
  const rows: PackListRow[] = [];
  for (const type of VOCAB_PACK_TYPE_ORDER) {
    const list = byType.get(type) ?? [];
    if (list.length === 0) continue;
    rows.push({ kind: 'section', packType: type });
    for (const pack of list) rows.push({ kind: 'pack', pack });
  }
  return rows;
}

export function packListRowKey(row: PackListRow): string {
  return row.kind === 'section' ? `section:${row.packType}` : `pack:${row.pack.slug}`;
}

export function packListRowType(row: PackListRow): 'section' | 'pack' {
  return row.kind;
}

export function packListRowSize(row: PackListRow): number {
  return row.kind === 'section' ? PACK_SECTION_ESTIMATE : PACK_ROW_ESTIMATE;
}

export function wordPages(
  pages: readonly { readonly data: readonly VocabPackWord[] }[],
): VocabPackWord[] {
  return pages.flatMap((page) => page.data);
}

/**
 * Expo Router may hand a param back as a one-element list. Empty is null.
 */
export function singleParam(value: string | readonly string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined || raw.length === 0) return null;
  return raw;
}
