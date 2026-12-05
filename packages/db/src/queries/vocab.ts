/**
 * Vocabulary packs, read side — ring 3. `GET /v1/vocab/packs` and
 * `GET /v1/vocab/packs/{slug}/words` (AQ29, `03 LB-3`).
 *
 * Batched: pack page words + senses in one query, one glosses read, one examples
 * read, one mnemonics read, one read for the examples' Bangla, one cards read. Never
 * N+1 (`06 §2` agent note).
 */
import { and, asc, eq, gt, inArray, or, sql } from 'drizzle-orm';
import { VOCAB_PACK_TYPE_ORDER, type VocabPackType } from '@boro/schemas';
import type { Database } from '../client.js';
import { CONTENT_LOCALE, CONTENT_LOCALES } from '../contentLocale.js';
import {
  mnemonics,
  wordExamples,
  wordPackItems,
  wordPacks,
  wordSenses,
  words,
} from '../schema/curriculum.js';
import { srsCards } from '../schema/learning.js';
import { translations } from '../schema/translations.js';

const PACK_TITLE_LOCALES = CONTENT_LOCALES;
const GLOSS_LOCALE = CONTENT_LOCALE.bn;
const MNEMONIC_LOCALE = CONTENT_LOCALE.bn;
/** `translations.field` values (`06 §2`; `gloss_2` is P138's second gloss). */
const SENSE_GLOSS = 'gloss';
const SENSE_GLOSS_2 = 'gloss_2';
const EXAMPLE_TEXT = 'text';

const TYPE_RANK = new Map(VOCAB_PACK_TYPE_ORDER.map((t, i) => [t, i]));

export interface VocabPackRow {
  readonly id: string;
  readonly slug: string;
  readonly packType: VocabPackType;
  readonly band: 'beginner' | 'medium' | 'advanced' | null;
  readonly icon: string | null;
  readonly ordinal: number;
  readonly title: { readonly bn: string; readonly en: string } | null;
  readonly wordIds: readonly string[];
}

export interface PackWordCursor {
  readonly ordinal: number;
  readonly wordId: string;
}

export interface VocabPackWordRow {
  readonly wordId: string;
  readonly ordinal: number;
  readonly lemma: string;
  readonly pos: string[];
  readonly cefr: 'pre_A1' | 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | null;
  readonly ipaGb: string | null;
  readonly senseId: string;
  readonly definitionEn: string;
  readonly glossBn: string | null;
  /** The sense's second Bangla gloss (`gloss_2`, P138), when authored. */
  readonly glossBn2: string | null;
  readonly example: string | null;
  /** That example's Bangla translation (`translations('word_example', …, 'text')`). */
  readonly exampleBn: string | null;
  readonly mnemonic: { readonly body: string; readonly technique: string } | null;
  readonly senseIds: readonly string[];
}

export interface SenseCardRow {
  readonly wordSenseId: string;
  readonly scheduledDays: number | null;
  /** When the card next falls due (a deck with nothing to study shows it, P130). */
  readonly dueAt: string | null;
}

function isPackType(value: string): value is VocabPackType {
  return (VOCAB_PACK_TYPE_ORDER as readonly string[]).includes(value);
}

function sortPacks<T extends { packType: string; ordinal: number; slug: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    // An unknown type sorts last; `isPackType` drops it before it reaches the wire.
    const ra = TYPE_RANK.get(a.packType as VocabPackType) ?? VOCAB_PACK_TYPE_ORDER.length;
    const rb = TYPE_RANK.get(b.packType as VocabPackType) ?? VOCAB_PACK_TYPE_ORDER.length;
    return ra - rb || a.ordinal - b.ordinal || a.slug.localeCompare(b.slug);
  });
}

/**
 * Every live pack, with the live word ids that have at least one live sense.
 * Titles are hydrated in one translations read. Progress counts are left to the
 * service (engine + cards).
 */
export async function listLivePacks(db: Database): Promise<VocabPackRow[]> {
  const packs = await db
    .select({
      id: wordPacks.id,
      slug: wordPacks.slug,
      packType: wordPacks.packType,
      band: wordPacks.band,
      icon: wordPacks.icon,
      ordinal: wordPacks.ordinal,
    })
    .from(wordPacks)
    .where(eq(wordPacks.status, 'live'));

  if (packs.length === 0) return [];

  const packIds = packs.map((p) => p.id);
  const membership = await db
    .select({
      packId: wordPackItems.packId,
      wordId: wordPackItems.wordId,
    })
    .from(wordPackItems)
    .innerJoin(words, and(eq(words.id, wordPackItems.wordId), eq(words.status, 'live')))
    .where(
      and(
        inArray(wordPackItems.packId, packIds),
        sql`EXISTS (
          SELECT 1 FROM word_senses ws
          WHERE ws.word_id = ${words.id} AND ws.status = 'live'
        )`,
      ),
    );
  const wordsByPack = new Map<string, string[]>();
  for (const row of membership) {
    const list = wordsByPack.get(row.packId) ?? [];
    list.push(row.wordId);
    wordsByPack.set(row.packId, list);
  }

  const titles = await loadPackTitles(
    db,
    packs.map((p) => p.id),
  );

  const rows: VocabPackRow[] = [];
  for (const p of sortPacks(packs)) {
    if (!isPackType(p.packType)) continue;
    rows.push({
      id: p.id,
      slug: p.slug,
      packType: p.packType,
      band: p.band,
      icon: p.icon,
      ordinal: p.ordinal,
      title: titles.get(p.id) ?? null,
      wordIds: wordsByPack.get(p.id) ?? [],
    });
  }
  return rows;
}

async function loadPackTitles(
  db: Database,
  packIds: readonly string[],
): Promise<Map<string, { bn: string; en: string }>> {
  const out = new Map<string, { bn?: string; en?: string }>();
  if (packIds.length === 0) return new Map();
  const tr = await db
    .select({
      id: translations.entityId,
      locale: translations.locale,
      value: translations.value,
    })
    .from(translations)
    .where(
      and(
        eq(translations.entityType, 'word_pack'),
        inArray(translations.entityId, [...packIds]),
        eq(translations.field, 'title'),
        inArray(translations.locale, [...PACK_TITLE_LOCALES]),
        eq(translations.status, 'live'),
      ),
    );
  for (const t of tr) {
    const entry = out.get(t.id) ?? {};
    if (t.locale === CONTENT_LOCALE.bn) entry.bn = t.value;
    else if (t.locale === CONTENT_LOCALE.en) entry.en = t.value;
    out.set(t.id, entry);
  }
  const both = new Map<string, { bn: string; en: string }>();
  for (const [id, t] of out) {
    if (t.bn !== undefined && t.en !== undefined) both.set(id, { bn: t.bn, en: t.en });
  }
  return both;
}

/** Null when the slug is unknown or the pack is not live. */
export async function findLivePackBySlug(db: Database, slug: string): Promise<VocabPackRow | null> {
  const [pack] = await db
    .select({
      id: wordPacks.id,
      slug: wordPacks.slug,
      packType: wordPacks.packType,
      band: wordPacks.band,
      icon: wordPacks.icon,
      ordinal: wordPacks.ordinal,
    })
    .from(wordPacks)
    .where(and(eq(wordPacks.slug, slug), eq(wordPacks.status, 'live')))
    .limit(1);
  if (pack === undefined || !isPackType(pack.packType)) return null;

  const membership = await db
    .select({ wordId: wordPackItems.wordId })
    .from(wordPackItems)
    .innerJoin(words, and(eq(words.id, wordPackItems.wordId), eq(words.status, 'live')))
    .where(
      and(
        eq(wordPackItems.packId, pack.id),
        sql`EXISTS (
          SELECT 1 FROM word_senses ws
          WHERE ws.word_id = ${words.id} AND ws.status = 'live'
        )`,
      ),
    );
  const titles = await loadPackTitles(db, [pack.id]);
  return {
    id: pack.id,
    slug: pack.slug,
    packType: pack.packType,
    band: pack.band,
    icon: pack.icon,
    ordinal: pack.ordinal,
    title: titles.get(pack.id) ?? null,
    wordIds: membership.map((m) => m.wordId),
  };
}

/**
 * One page of live pack words that have a live sense, ordered by item ordinal
 * then word id. Keyset on that pair. Hydrates the first live sense, its gloss,
 * first live example and live bn-BD mnemonic in batched reads.
 */
export async function listPackWords(
  db: Database,
  args: {
    readonly packId: string;
    readonly limit: number;
    readonly after: PackWordCursor | null;
    /**
     * Only these words, still in pack order (deck study, P114). Absent means the
     * whole pack. An empty list is no words, not every word.
     */
    readonly wordIds?: readonly string[];
  },
): Promise<VocabPackWordRow[]> {
  if (args.wordIds !== undefined && args.wordIds.length === 0) return [];
  const page = await db
    .select({
      wordId: words.id,
      ordinal: wordPackItems.ordinal,
      lemma: words.lemma,
      pos: words.pos,
      cefr: words.cefr,
      ipaGb: words.ipaGb,
    })
    .from(wordPackItems)
    .innerJoin(words, and(eq(words.id, wordPackItems.wordId), eq(words.status, 'live')))
    .where(
      and(
        eq(wordPackItems.packId, args.packId),
        sql`EXISTS (
          SELECT 1 FROM word_senses ws
          WHERE ws.word_id = ${words.id} AND ws.status = 'live'
        )`,
        args.wordIds === undefined ? sql`true` : inArray(wordPackItems.wordId, [...args.wordIds]),
        args.after === null
          ? sql`true`
          : or(
              gt(wordPackItems.ordinal, args.after.ordinal),
              and(
                eq(wordPackItems.ordinal, args.after.ordinal),
                gt(wordPackItems.wordId, args.after.wordId),
              ),
            ),
      ),
    )
    .orderBy(asc(wordPackItems.ordinal), asc(words.id))
    .limit(args.limit);
  if (page.length === 0) return [];

  const content = await hydrateWords(db, page);
  const out: VocabPackWordRow[] = [];
  for (const w of page) {
    const row = content.get(w.wordId);
    if (row !== undefined) out.push({ ...row, ordinal: w.ordinal });
  }
  return out;
}

/** A live word with its first live sense's content: a pack word row without its place. */
export type LiveWordContentRow = Omit<VocabPackWordRow, 'ordinal'>;

/**
 * Live words by id, each with the content the pack word list shows (first live sense,
 * its `bn-BD` gloss, first live example, live mnemonic). A word that is not live or
 * has no live sense is absent. Batched like `listPackWords` (My Words, T-046).
 */
export async function listLiveWordContent(
  db: Database,
  wordIds: readonly string[],
): Promise<Map<string, LiveWordContentRow>> {
  if (wordIds.length === 0) return new Map();
  const rows = await db
    .select({
      wordId: words.id,
      lemma: words.lemma,
      pos: words.pos,
      cefr: words.cefr,
      ipaGb: words.ipaGb,
    })
    .from(words)
    .where(and(inArray(words.id, [...wordIds]), eq(words.status, 'live')));
  return hydrateWords(db, rows);
}

/**
 * The first-sense content for a page of words: one senses read, then three batched
 * reads (glosses, examples, mnemonics), then one for the first examples' Bangla.
 */
async function hydrateWords(
  db: Database,
  page: readonly {
    readonly wordId: string;
    readonly lemma: string;
    readonly pos: string[];
    readonly cefr: VocabPackWordRow['cefr'];
    readonly ipaGb: string | null;
  }[],
): Promise<Map<string, LiveWordContentRow>> {
  const wordIds = page.map((w) => w.wordId);
  const senses = await db
    .select({
      id: wordSenses.id,
      wordId: wordSenses.wordId,
      ordinal: wordSenses.ordinal,
      definitionEn: wordSenses.defSimpleEn,
    })
    .from(wordSenses)
    .where(and(inArray(wordSenses.wordId, wordIds), eq(wordSenses.status, 'live')))
    .orderBy(asc(wordSenses.ordinal), asc(wordSenses.id));

  const firstSense = new Map<string, (typeof senses)[number]>();
  const senseIdsByWord = new Map<string, string[]>();
  for (const s of senses) {
    const list = senseIdsByWord.get(s.wordId) ?? [];
    list.push(s.id);
    senseIdsByWord.set(s.wordId, list);
    if (!firstSense.has(s.wordId)) firstSense.set(s.wordId, s);
  }

  const firstSenseIds = [...firstSense.values()].map((s) => s.id);
  const glossBySense = new Map<string, string>();
  const gloss2BySense = new Map<string, string>();
  const exampleBySense = new Map<string, { id: string; textEn: string }>();
  const exampleBnById = new Map<string, string>();
  const mnemonicBySense = new Map<string, { body: string; technique: string }>();

  if (firstSenseIds.length > 0) {
    const [glossRows, exampleRows, mnemonicRows] = await Promise.all([
      db
        .select({
          senseId: translations.entityId,
          field: translations.field,
          value: translations.value,
        })
        .from(translations)
        .where(
          and(
            eq(translations.entityType, 'word_sense'),
            inArray(translations.entityId, firstSenseIds),
            eq(translations.locale, GLOSS_LOCALE),
            inArray(translations.field, [SENSE_GLOSS, SENSE_GLOSS_2]),
            eq(translations.status, 'live'),
          ),
        ),
      db
        .select({
          id: wordExamples.id,
          senseId: wordExamples.senseId,
          textEn: wordExamples.textEn,
          ordinal: wordExamples.ordinal,
        })
        .from(wordExamples)
        .where(and(inArray(wordExamples.senseId, firstSenseIds), eq(wordExamples.status, 'live')))
        .orderBy(asc(wordExamples.ordinal), asc(wordExamples.id)),
      db
        .select({
          senseId: mnemonics.senseId,
          body: mnemonics.body,
          technique: mnemonics.technique,
        })
        .from(mnemonics)
        .where(
          and(
            inArray(mnemonics.senseId, firstSenseIds),
            eq(mnemonics.locale, MNEMONIC_LOCALE),
            eq(mnemonics.status, 'live'),
          ),
        ),
    ]);

    for (const g of glossRows) {
      (g.field === SENSE_GLOSS_2 ? gloss2BySense : glossBySense).set(g.senseId, g.value);
    }
    for (const e of exampleRows) {
      if (!exampleBySense.has(e.senseId)) {
        exampleBySense.set(e.senseId, { id: e.id, textEn: e.textEn });
      }
    }
    for (const m of mnemonicRows) {
      mnemonicBySense.set(m.senseId, { body: m.body, technique: m.technique });
    }

    const firstExampleIds = [...exampleBySense.values()].map((e) => e.id);
    if (firstExampleIds.length > 0) {
      const exampleBnRows = await db
        .select({ exampleId: translations.entityId, value: translations.value })
        .from(translations)
        .where(
          and(
            eq(translations.entityType, 'word_example'),
            inArray(translations.entityId, firstExampleIds),
            eq(translations.locale, GLOSS_LOCALE),
            eq(translations.field, EXAMPLE_TEXT),
            eq(translations.status, 'live'),
          ),
        );
      for (const r of exampleBnRows) exampleBnById.set(r.exampleId, r.value);
    }
  }

  const out = new Map<string, LiveWordContentRow>();
  for (const w of page) {
    const sense = firstSense.get(w.wordId);
    if (sense === undefined) continue;
    const example = exampleBySense.get(sense.id);
    out.set(w.wordId, {
      wordId: w.wordId,
      lemma: w.lemma,
      pos: w.pos,
      cefr: w.cefr,
      ipaGb: w.ipaGb,
      senseId: sense.id,
      definitionEn: sense.definitionEn,
      glossBn: glossBySense.get(sense.id) ?? null,
      glossBn2: gloss2BySense.get(sense.id) ?? null,
      example: example?.textEn ?? null,
      exampleBn: example === undefined ? null : (exampleBnById.get(example.id) ?? null),
      mnemonic: mnemonicBySense.get(sense.id) ?? null,
      senseIds: senseIdsByWord.get(w.wordId) ?? [sense.id],
    });
  }
  return out;
}

/** The learner's word-sense cards for the given sense ids — one query. */
export async function listSenseCards(
  db: Database,
  userId: string,
  senseIds: readonly string[],
): Promise<SenseCardRow[]> {
  if (senseIds.length === 0) return [];
  const rows = await db
    .select({
      wordSenseId: srsCards.wordSenseId,
      scheduledDays: srsCards.scheduledDays,
      dueAt: srsCards.dueAt,
    })
    .from(srsCards)
    .where(
      and(
        eq(srsCards.userId, userId),
        eq(srsCards.targetType, 'word_sense'),
        inArray(srsCards.wordSenseId, [...senseIds]),
      ),
    );
  return rows
    .filter(
      (r): r is { wordSenseId: string; scheduledDays: number | null; dueAt: string | null } =>
        r.wordSenseId !== null,
    )
    .map((r) => ({ wordSenseId: r.wordSenseId, scheduledDays: r.scheduledDays, dueAt: r.dueAt }));
}

/**
 * All sense ids for the given words that are live — used to score pack progress
 * without paging. One query.
 */
export async function listLiveSenseIdsForWords(
  db: Database,
  wordIds: readonly string[],
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (wordIds.length === 0) return out;
  const rows = await db
    .select({ id: wordSenses.id, wordId: wordSenses.wordId })
    .from(wordSenses)
    .where(and(inArray(wordSenses.wordId, [...wordIds]), eq(wordSenses.status, 'live')));
  for (const r of rows) {
    const list = out.get(r.wordId) ?? [];
    list.push(r.id);
    out.set(r.wordId, list);
  }
  return out;
}
