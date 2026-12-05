/**
 * The content pipeline's way back from review — ring 3. `21 §13` CSQ10 (decided
 * 2026-12-05): `05b-export` writes the approved words in Postgres back to the pipeline's
 * word file, so `07-generate-ex` and `08-validate` read reviewed records (`21 §3`).
 *
 * Read-only. "Approved" means the word is `live` AND its newest review in the audit log
 * is a `word.approve` (P101: the review record is the audit row, DBQ12). A fixed handful
 * of queries whatever the number of words — one per table, translations in one read.
 */
import { and, asc, desc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { CONTENT_LOCALE } from '../contentLocale.js';
import {
  mnemonics,
  wordExamples,
  wordPackItems,
  wordPacks,
  wordSenses,
  words,
} from '../schema/curriculum.js';
import { auditLog } from '../schema/ops.js';
import { translations } from '../schema/translations.js';

const SENSE_GLOSS = { entityType: 'word_sense', field: 'gloss' } as const;
const EXAMPLE_TEXT = { entityType: 'word_example', field: 'text' } as const;
const REVIEW_ACTIONS = ['word.approve', 'word.reject'] as const;

export interface ApprovedWordRow {
  readonly id: string;
  readonly lemma: string;
  readonly pos: string[];
  readonly cefrjLevel: string | null;
  readonly frequencyRank: number | null;
  readonly ngslRank: number | null;
  readonly ipaUs: string | null;
  readonly stressPattern: string | null;
  readonly syllabification: string | null;
  readonly wordFamily: string[];
  /** When the newest `word.approve` was written. */
  readonly reviewedAt: string;
  /** Pack slugs, sorted. */
  readonly packs: readonly string[];
  /** The `live` senses, by ordinal. */
  readonly senses: readonly {
    readonly id: string;
    readonly ordinal: number;
    readonly pos: string;
    readonly defSimpleEn: string;
    /** The one `bn-BD` gloss `translations` holds per sense (DBQ12 (d)), or null. */
    readonly glossBn: string | null;
    readonly collocations: string[];
    /** The `live` examples, by ordinal. */
    readonly examples: readonly {
      readonly textEn: string;
      readonly textBn: string | null;
    }[];
    /** Every non-archived `bn-BD` candidate, oldest first — the editor's `1/2/3` order. */
    readonly mnemonics: readonly {
      readonly technique: string;
      readonly body: string;
      readonly live: boolean;
    }[];
  }[];
}

/** Every approved, live word, whole, sorted by lemma. */
export async function listApprovedWords(db: Database): Promise<ApprovedWordRow[]> {
  // The newest review per word: DISTINCT ON keeps the first row of each entity.
  const reviews = await db
    .selectDistinctOn([auditLog.entityId], {
      entityId: auditLog.entityId,
      action: auditLog.action,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .where(and(eq(auditLog.entityType, 'word'), inArray(auditLog.action, [...REVIEW_ACTIONS])))
    .orderBy(asc(auditLog.entityId), desc(auditLog.createdAt), desc(auditLog.id));
  const approvedAt = new Map<string, string>();
  for (const r of reviews) {
    if (r.action === 'word.approve' && r.entityId !== null) approvedAt.set(r.entityId, r.createdAt);
  }
  if (approvedAt.size === 0) return [];

  const ws = await db
    .select()
    .from(words)
    .where(and(inArray(words.id, [...approvedAt.keys()]), eq(words.status, 'live')))
    .orderBy(asc(words.lemma));
  if (ws.length === 0) return [];
  const wordIds = ws.map((w) => w.id);

  const senses = await db
    .select()
    .from(wordSenses)
    .where(and(inArray(wordSenses.wordId, wordIds), eq(wordSenses.status, 'live')))
    .orderBy(asc(wordSenses.wordId), asc(wordSenses.ordinal));
  const senseIds = senses.map((s) => s.id);

  const [examples, mnems, packs] = await Promise.all([
    senseIds.length === 0
      ? Promise.resolve([])
      : db
          .select()
          .from(wordExamples)
          .where(and(inArray(wordExamples.senseId, senseIds), eq(wordExamples.status, 'live')))
          .orderBy(asc(wordExamples.senseId), asc(wordExamples.ordinal)),
    senseIds.length === 0
      ? Promise.resolve([])
      : db
          .select({
            senseId: mnemonics.senseId,
            technique: mnemonics.technique,
            body: mnemonics.body,
            status: mnemonics.status,
          })
          .from(mnemonics)
          .where(
            and(
              inArray(mnemonics.senseId, senseIds),
              eq(mnemonics.locale, CONTENT_LOCALE.bn),
              ne(mnemonics.status, 'archived'),
            ),
          )
          .orderBy(asc(mnemonics.createdAt), asc(mnemonics.id)),
    db
      .select({ wordId: wordPackItems.wordId, slug: wordPacks.slug })
      .from(wordPackItems)
      .innerJoin(wordPacks, eq(wordPacks.id, wordPackItems.packId))
      .where(inArray(wordPackItems.wordId, wordIds))
      .orderBy(asc(wordPacks.slug)),
  ]);

  const exampleIds = examples.map((e) => e.id);
  const texts = await db
    .select({
      entityType: translations.entityType,
      entityId: translations.entityId,
      value: translations.value,
    })
    .from(translations)
    .where(
      and(
        eq(translations.locale, CONTENT_LOCALE.bn),
        or(
          senseIds.length === 0
            ? sql`false`
            : and(
                eq(translations.entityType, SENSE_GLOSS.entityType),
                eq(translations.field, SENSE_GLOSS.field),
                inArray(translations.entityId, senseIds),
              ),
          exampleIds.length === 0
            ? sql`false`
            : and(
                eq(translations.entityType, EXAMPLE_TEXT.entityType),
                eq(translations.field, EXAMPLE_TEXT.field),
                inArray(translations.entityId, exampleIds),
              ),
        ),
      ),
    );
  const bn = new Map(texts.map((t) => [`${t.entityType}:${t.entityId}`, t.value]));

  return ws.map((w) => ({
    id: w.id,
    lemma: w.lemma,
    pos: w.pos,
    cefrjLevel: w.cefrjLevel,
    frequencyRank: w.frequencyRank,
    ngslRank: w.ngslRank,
    ipaUs: w.ipaUs,
    stressPattern: w.stressPattern,
    syllabification: w.syllabification,
    wordFamily: w.wordFamily,
    reviewedAt: approvedAt.get(w.id) as string,
    packs: packs.filter((p) => p.wordId === w.id).map((p) => p.slug),
    senses: senses
      .filter((s) => s.wordId === w.id)
      .map((s) => ({
        id: s.id,
        ordinal: s.ordinal,
        pos: s.pos,
        defSimpleEn: s.defSimpleEn,
        glossBn: bn.get(`${SENSE_GLOSS.entityType}:${s.id}`) ?? null,
        collocations: s.collocations,
        examples: examples
          .filter((e) => e.senseId === s.id)
          .map((e) => ({
            textEn: e.textEn,
            textBn: bn.get(`${EXAMPLE_TEXT.entityType}:${e.id}`) ?? null,
          })),
        mnemonics: mnems
          .filter((m) => m.senseId === s.id)
          .map((m) => ({ technique: m.technique, body: m.body, live: m.status === 'live' })),
      })),
  }));
}
