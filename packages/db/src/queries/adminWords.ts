/**
 * The admin word editor — ring 3. `20 §5.3` screen 1, `21 §7`, T-071, AQ33.
 *
 * Reads one word whole (senses, `bn-BD` texts from `translations`, examples, mnemonic
 * candidates, packs, the last review) and changes it with one audit row per change in
 * the same transaction (CLAUDE.md §10). WHO may change what is the caller's (the
 * engine's `canEditContent` / `canTransition`); this module only enforces "you saw the
 * current version" and "these ids are this word's".
 */
import { and, asc, desc, eq, gt, inArray, ne, notInArray, or, sql } from 'drizzle-orm';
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
import type { ContentStatusValue } from './admin.js';
import type { Tx } from './completion.js';

/** An unranked word sorts after every ranked one; the cursor carries this value. */
export const UNRANKED_WORD = 2_147_483_647;

const SENSE_GLOSS = { entityType: 'word_sense', field: 'gloss' } as const;
/** DBQ12 (d): the second gloss is its own row on the sense (`24 §5` P138). */
const SENSE_GLOSS_2 = { entityType: 'word_sense', field: 'gloss_2' } as const;
/** DBQ12 (c): the BD-error note, likewise. */
const SENSE_BD_NOTE = { entityType: 'word_sense', field: 'bd_error_note' } as const;
const EXAMPLE_TEXT = { entityType: 'word_example', field: 'text' } as const;
/** Every `bn-BD` text of a sense: read together, made live together on approve. */
const SENSE_FIELDS = [SENSE_GLOSS.field, SENSE_GLOSS_2.field, SENSE_BD_NOTE.field];

type TextTarget =
  typeof SENSE_GLOSS | typeof SENSE_GLOSS_2 | typeof SENSE_BD_NOTE | typeof EXAMPLE_TEXT;

/** The key `readBn` files a text under. */
function textKey(target: TextTarget, id: string): string {
  return `${target.entityType}:${target.field}:${id}`;
}
const REVIEW_ACTIONS = ['word.approve', 'word.reject'] as const;

export interface WordQueueRow {
  readonly id: string;
  readonly lemma: string;
  readonly pos: string[];
  readonly cefr: string | null;
  readonly band: string | null;
  readonly frequencyRank: number | null;
  readonly status: ContentStatusValue;
}

export interface WordQueueCursor {
  readonly rank: number;
  readonly id: string;
}

const rankKey = sql<number>`coalesce(${words.frequencyRank}, ${UNRANKED_WORD})`;

/**
 * Words in one status, most frequent first, keyset on `(coalesce(rank), id)`. A word
 * approved or rejected leaves the status, so a cursor taken before stays valid.
 */
export async function listWordQueue(
  db: Database,
  a: {
    readonly status: ContentStatusValue;
    readonly limit: number;
    readonly after: WordQueueCursor | null;
  },
): Promise<WordQueueRow[]> {
  const after =
    a.after === null
      ? undefined
      : or(
          gt(rankKey, a.after.rank),
          and(sql`${rankKey} = ${a.after.rank}`, gt(words.id, a.after.id)),
        );
  return db
    .select({
      id: words.id,
      lemma: words.lemma,
      pos: words.pos,
      cefr: words.cefr,
      band: words.band,
      frequencyRank: words.frequencyRank,
      status: words.status,
    })
    .from(words)
    .where(and(eq(words.status, a.status), after))
    .orderBy(asc(rankKey), asc(words.id))
    .limit(a.limit);
}

/** How many words have this status now — the progress counter's denominator. */
export async function countWordsByStatus(
  db: Database,
  status: ContentStatusValue,
): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(words)
    .where(eq(words.status, status));
  return row?.n ?? 0;
}

export interface AdminWordReviewRow {
  readonly decision: 'approve' | 'reject';
  readonly at: string;
  readonly by: string | null;
  readonly note: string | null;
}

export interface AdminWordRow {
  readonly id: string;
  readonly lemma: string;
  readonly pos: string[];
  readonly cefr: string | null;
  readonly band: string | null;
  readonly frequencyRank: number | null;
  readonly ipaGb: string | null;
  readonly ipaUs: string | null;
  readonly syllabification: string | null;
  readonly audioGbId: string | null;
  readonly audioUsId: string | null;
  readonly wordFamily: string[];
  readonly status: ContentStatusValue;
  readonly updatedAt: string;
  readonly senses: readonly {
    readonly id: string;
    readonly ordinal: number;
    readonly pos: string;
    readonly defSimpleEn: string;
    readonly glossBn: string | null;
    readonly glossBn2: string | null;
    readonly bdErrorNote: string | null;
    readonly register: string | null;
    readonly collocations: string[];
    readonly synonyms: string[];
    readonly antonyms: string[];
    readonly status: ContentStatusValue;
    readonly examples: readonly {
      readonly id: string;
      readonly ordinal: number;
      readonly textEn: string;
      readonly textBn: string | null;
      readonly audioId: string | null;
      readonly status: ContentStatusValue;
    }[];
    readonly mnemonics: readonly {
      readonly id: string;
      readonly technique: string;
      readonly body: string;
      readonly bridge: string | null;
      readonly status: ContentStatusValue;
      readonly reviewedBy: string | null;
      readonly reviewedAt: string | null;
    }[];
  }[];
  readonly packs: readonly {
    readonly id: string;
    readonly slug: string;
    readonly packType: string;
    readonly status: ContentStatusValue;
  }[];
  readonly lastReview: AdminWordReviewRow | null;
}

/**
 * One word, whole, or null. A fixed handful of queries whatever the word's size —
 * one per table, translations in one read (`06 §3`: never N+1).
 */
export async function loadAdminWord(db: Database, wordId: string): Promise<AdminWordRow | null> {
  const [w] = await db.select().from(words).where(eq(words.id, wordId)).limit(1);
  if (w === undefined) return null;

  const senses = await db
    .select()
    .from(wordSenses)
    .where(eq(wordSenses.wordId, wordId))
    .orderBy(asc(wordSenses.ordinal));
  const senseIds = senses.map((s) => s.id);

  const [examples, mnems, packs, lastReview] = await Promise.all([
    senseIds.length === 0
      ? Promise.resolve([])
      : db
          .select()
          .from(wordExamples)
          .where(inArray(wordExamples.senseId, senseIds))
          .orderBy(asc(wordExamples.senseId), asc(wordExamples.ordinal)),
    senseIds.length === 0
      ? Promise.resolve([])
      : db
          .select({
            id: mnemonics.id,
            senseId: mnemonics.senseId,
            technique: mnemonics.technique,
            body: mnemonics.body,
            bridge: mnemonics.bridge,
            status: mnemonics.status,
            reviewedBy: mnemonics.reviewedBy,
            reviewedAt: mnemonics.reviewedAt,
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
      .select({
        id: wordPacks.id,
        slug: wordPacks.slug,
        packType: wordPacks.packType,
        status: wordPacks.status,
      })
      .from(wordPackItems)
      .innerJoin(wordPacks, eq(wordPacks.id, wordPackItems.packId))
      .where(eq(wordPackItems.wordId, wordId))
      .orderBy(asc(wordPacks.slug)),
    lastWordReview(db, wordId),
  ]);

  const bn = await readBn(
    db,
    senseIds,
    examples.map((e) => e.id),
  );

  return {
    id: w.id,
    lemma: w.lemma,
    pos: w.pos,
    cefr: w.cefr,
    band: w.band,
    frequencyRank: w.frequencyRank,
    ipaGb: w.ipaGb,
    ipaUs: w.ipaUs,
    syllabification: w.syllabification,
    audioGbId: w.audioGbId,
    audioUsId: w.audioUsId,
    wordFamily: w.wordFamily,
    status: w.status,
    updatedAt: w.updatedAt,
    senses: senses.map((s) => ({
      id: s.id,
      ordinal: s.ordinal,
      pos: s.pos,
      defSimpleEn: s.defSimpleEn,
      glossBn: bn.get(textKey(SENSE_GLOSS, s.id)) ?? null,
      glossBn2: bn.get(textKey(SENSE_GLOSS_2, s.id)) ?? null,
      bdErrorNote: bn.get(textKey(SENSE_BD_NOTE, s.id)) ?? null,
      register: s.register,
      collocations: s.collocations,
      synonyms: s.synonyms,
      antonyms: s.antonyms,
      status: s.status,
      examples: examples
        .filter((e) => e.senseId === s.id)
        .map((e) => ({
          id: e.id,
          ordinal: e.ordinal,
          textEn: e.textEn,
          textBn: bn.get(textKey(EXAMPLE_TEXT, e.id)) ?? null,
          audioId: e.audioId,
          status: e.status,
        })),
      mnemonics: mnems
        .filter((m) => m.senseId === s.id)
        .map((m) => ({
          id: m.id,
          technique: m.technique,
          body: m.body,
          bridge: m.bridge,
          status: m.status,
          reviewedBy: m.reviewedBy,
          reviewedAt: m.reviewedAt,
        })),
    })),
    packs,
    lastReview,
  };
}

/** The newest approve or reject in the audit log (P101) — `audit_entity_idx`. */
async function lastWordReview(
  db: Database | Tx,
  wordId: string,
): Promise<AdminWordReviewRow | null> {
  const [row] = await db
    .select({
      action: auditLog.action,
      actorId: auditLog.actorId,
      createdAt: auditLog.createdAt,
      after: auditLog.after,
    })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.entityType, 'word'),
        eq(auditLog.entityId, wordId),
        inArray(auditLog.action, [...REVIEW_ACTIONS]),
      ),
    )
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(1);
  if (row === undefined) return null;
  return {
    decision: row.action === 'word.approve' ? 'approve' : 'reject',
    at: row.createdAt,
    by: row.actorId,
    note: noteOf(row.after),
  };
}

function noteOf(after: unknown): string | null {
  if (typeof after !== 'object' || after === null) return null;
  const note = (after as { note?: unknown }).note;
  return typeof note === 'string' ? note : null;
}

export interface FieldProblem {
  readonly path: string;
  readonly code: string;
}

/** Who is changing it — every audit row carries this (`20 §5.3`). */
export interface WordActor {
  readonly actorId: string;
  readonly ip: string | null;
  readonly userAgent: string | null;
}

export type WordChangeOutcome =
  | { readonly kind: 'not_found' }
  | { readonly kind: 'forbidden'; readonly status: ContentStatusValue }
  | { readonly kind: 'stale'; readonly status: ContentStatusValue; readonly updatedAt: string }
  | { readonly kind: 'invalid'; readonly fields: readonly FieldProblem[] }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'changed' };

type WordInsert = typeof words.$inferInsert;

export interface WordEdit {
  readonly cefr?: WordInsert['cefr'] | undefined;
  readonly band?: WordInsert['band'] | undefined;
  readonly ipaGb?: string | null | undefined;
  readonly ipaUs?: string | null | undefined;
  /** The whole family, replacing the old list (CSQ15). */
  readonly wordFamily?: readonly string[] | undefined;
  readonly senses: readonly {
    readonly id: string;
    readonly defSimpleEn?: string | undefined;
    readonly glossBn?: string | undefined;
    readonly glossBn2?: string | undefined;
    readonly bdErrorNote?: string | undefined;
    readonly collocations?: readonly string[] | undefined;
  }[];
  readonly examples: readonly {
    readonly id: string;
    readonly textEn?: string | undefined;
    readonly textBn?: string | undefined;
  }[];
}

/** Same instant at the precision the client was shown (ISO, milliseconds). */
function sameInstant(a: string, b: string): boolean {
  return Date.parse(a) === Date.parse(b);
}

type WordFieldKey = 'cefr' | 'band' | 'ipaGb' | 'ipaUs';
const WORD_FIELDS: readonly WordFieldKey[] = ['cefr', 'band', 'ipaGb', 'ipaUs'];

/**
 * Applies an edit to one word and writes ONE `word.edit` audit row holding only what
 * changed, before and after, in one transaction. The word row is locked first and its
 * `updated_at` is the version of the whole record: any change below it bumps it, so a
 * second editor working from the old version gets `stale`.
 */
export async function updateAdminWord(
  db: Database,
  a: {
    readonly wordId: string;
    readonly expectedUpdatedAt: string;
    readonly mayEdit: (status: ContentStatusValue) => boolean;
    readonly edit: WordEdit;
    readonly actor: WordActor;
  },
): Promise<WordChangeOutcome> {
  return db.transaction(async (tx) => {
    const [w] = await tx.select().from(words).where(eq(words.id, a.wordId)).for('update');
    if (w === undefined) return { kind: 'not_found' };
    if (!a.mayEdit(w.status)) return { kind: 'forbidden', status: w.status };
    if (!sameInstant(w.updatedAt, a.expectedUpdatedAt)) {
      return { kind: 'stale', status: w.status, updatedAt: w.updatedAt };
    }

    const senses = await tx.select().from(wordSenses).where(eq(wordSenses.wordId, a.wordId));
    const senseById = new Map(senses.map((s) => [s.id, s]));
    const examples =
      senses.length === 0
        ? []
        : await tx
            .select()
            .from(wordExamples)
            .where(
              inArray(
                wordExamples.senseId,
                senses.map((s) => s.id),
              ),
            );
    const exampleById = new Map(examples.map((e) => [e.id, e]));

    const fields: FieldProblem[] = [];
    a.edit.senses.forEach((s, i) => {
      if (!senseById.has(s.id)) fields.push({ path: `senses.${i}.id`, code: 'not_on_word' });
    });
    a.edit.examples.forEach((e, i) => {
      if (!exampleById.has(e.id)) fields.push({ path: `examples.${i}.id`, code: 'not_on_word' });
    });
    if (fields.length > 0) return { kind: 'invalid', fields };

    const bnNow = await readBn(
      tx,
      a.edit.senses
        .filter(
          (s) => s.glossBn !== undefined || s.glossBn2 !== undefined || s.bdErrorNote !== undefined,
        )
        .map((s) => s.id),
      a.edit.examples.filter((e) => e.textBn !== undefined).map((e) => e.id),
    );

    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    const wordSet: Partial<Pick<WordInsert, WordFieldKey | 'wordFamily'>> = {};
    for (const key of WORD_FIELDS) {
      const next = a.edit[key];
      if (next === undefined || next === w[key]) continue;
      before[key] = w[key];
      after[key] = next;
      Object.assign(wordSet, { [key]: next });
    }
    const family = a.edit.wordFamily;
    if (family !== undefined && JSON.stringify(family) !== JSON.stringify(w.wordFamily)) {
      before['wordFamily'] = w.wordFamily;
      after['wordFamily'] = family;
      wordSet.wordFamily = [...family];
    }

    const senseBefore: Record<string, Record<string, unknown>> = {};
    const senseAfter: Record<string, Record<string, unknown>> = {};
    const senseWrites: { target: TextTarget; id: string; value: string }[] = [];
    for (const edit of a.edit.senses) {
      const cur = senseById.get(edit.id);
      if (cur === undefined) continue;
      const b: Record<string, unknown> = {};
      const n: Record<string, unknown> = {};
      const set: { defSimpleEn?: string; collocations?: string[] } = {};
      if (edit.defSimpleEn !== undefined && edit.defSimpleEn !== cur.defSimpleEn) {
        b['defSimpleEn'] = cur.defSimpleEn;
        n['defSimpleEn'] = edit.defSimpleEn;
        set.defSimpleEn = edit.defSimpleEn;
      }
      if (
        edit.collocations !== undefined &&
        JSON.stringify(edit.collocations) !== JSON.stringify(cur.collocations)
      ) {
        b['collocations'] = cur.collocations;
        n['collocations'] = edit.collocations;
        set.collocations = [...edit.collocations];
      }
      // Each Bangla text of the sense is its own `translations` row (DBQ12 (c), (d)).
      for (const [key, target] of [
        ['glossBn', SENSE_GLOSS],
        ['glossBn2', SENSE_GLOSS_2],
        ['bdErrorNote', SENSE_BD_NOTE],
      ] as const) {
        const next = edit[key];
        const now = bnNow.get(textKey(target, edit.id)) ?? null;
        if (next === undefined || next === now) continue;
        b[key] = now;
        n[key] = next;
        senseWrites.push({ target, id: edit.id, value: next });
      }
      if (Object.keys(set).length > 0) {
        await tx.update(wordSenses).set(set).where(eq(wordSenses.id, edit.id));
      }
      if (Object.keys(n).length > 0) {
        senseBefore[edit.id] = b;
        senseAfter[edit.id] = n;
      }
    }

    const exampleBefore: Record<string, Record<string, unknown>> = {};
    const exampleAfter: Record<string, Record<string, unknown>> = {};
    const textWrites: { target: TextTarget; id: string; value: string }[] = [];
    for (const edit of a.edit.examples) {
      const cur = exampleById.get(edit.id);
      if (cur === undefined) continue;
      const b: Record<string, unknown> = {};
      const n: Record<string, unknown> = {};
      if (edit.textEn !== undefined && edit.textEn !== cur.textEn) {
        b['textEn'] = cur.textEn;
        n['textEn'] = edit.textEn;
        await tx
          .update(wordExamples)
          .set({ textEn: edit.textEn })
          .where(eq(wordExamples.id, edit.id));
      }
      const text = bnNow.get(textKey(EXAMPLE_TEXT, edit.id)) ?? null;
      if (edit.textBn !== undefined && edit.textBn !== text) {
        b['textBn'] = text;
        n['textBn'] = edit.textBn;
        textWrites.push({ target: EXAMPLE_TEXT, id: edit.id, value: edit.textBn });
      }
      if (Object.keys(n).length > 0) {
        exampleBefore[edit.id] = b;
        exampleAfter[edit.id] = n;
      }
    }
    if (Object.keys(senseAfter).length > 0) {
      before['senses'] = senseBefore;
      after['senses'] = senseAfter;
    }
    if (Object.keys(exampleAfter).length > 0) {
      before['examples'] = exampleBefore;
      after['examples'] = exampleAfter;
    }
    if (Object.keys(after).length === 0) return { kind: 'unchanged' };

    // A new Bangla text on a live word is live at once (`09 §8`); on any other word it
    // is a draft until the word is approved. An existing row keeps its status.
    const newStatus = w.status === 'live' ? 'live' : 'draft';
    for (const { target, ...write } of [...senseWrites, ...textWrites]) {
      await tx
        .insert(translations)
        .values({
          entityType: target.entityType,
          entityId: write.id,
          locale: CONTENT_LOCALE.bn,
          field: target.field,
          value: write.value,
          status: newStatus,
          updatedBy: a.actor.actorId,
        })
        .onConflictDoUpdate({
          target: [
            translations.entityType,
            translations.entityId,
            translations.locale,
            translations.field,
          ],
          set: { value: write.value, updatedBy: a.actor.actorId, updatedAt: sql`now()` },
        });
    }

    await tx
      .update(words)
      .set({ ...wordSet, updatedAt: sql`now()` })
      .where(eq(words.id, a.wordId));
    await tx.insert(auditLog).values({
      actorId: a.actor.actorId,
      action: 'word.edit',
      entityType: 'word',
      entityId: a.wordId,
      before,
      after,
      ip: a.actor.ip,
      userAgent: a.actor.userAgent,
    });
    return { kind: 'changed' };
  });
}

/**
 * The `bn-BD` texts of these senses (gloss, second gloss, BD-error note) and examples,
 * any status, keyed by `textKey`.
 */
async function readBn(
  tx: Database | Tx,
  senseIds: readonly string[],
  exampleIds: readonly string[],
): Promise<Map<string, string>> {
  if (senseIds.length === 0 && exampleIds.length === 0) return new Map();
  const rows = await tx
    .select({
      entityType: translations.entityType,
      field: translations.field,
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
                inArray(translations.field, SENSE_FIELDS),
                inArray(translations.entityId, [...senseIds]),
              ),
          exampleIds.length === 0
            ? sql`false`
            : and(
                eq(translations.entityType, EXAMPLE_TEXT.entityType),
                eq(translations.field, EXAMPLE_TEXT.field),
                inArray(translations.entityId, [...exampleIds]),
              ),
        ),
      ),
    );
  return new Map(rows.map((r) => [`${r.entityType}:${r.field}:${r.entityId}`, r.value]));
}

export type WordReviewOutcome =
  | Exclude<WordChangeOutcome, { kind: 'changed' } | { kind: 'unchanged' } | { kind: 'forbidden' }>
  | { readonly kind: 'not_ready'; readonly missing: readonly FieldProblem[] }
  | {
      readonly kind: 'reviewed';
      readonly status: ContentStatusValue;
      readonly updatedAt: string;
      readonly review: AdminWordReviewRow;
    };

/**
 * Approves (in_review → live) or rejects (in_review → draft) one word, and writes its
 * `word.approve` / `word.reject` audit row — the record of who reviewed it, when, and
 * why (P101) — in one transaction. Whether this admin may is the caller's
 * (`canTransition`); this checks the word is still in review at the version shown.
 *
 * Approve makes the reviewed record live with it (P101): every sense that is not
 * archived, those senses' draft or in-review examples, and their `bn-BD` texts — both
 * glosses, the BD-error note (DBQ12 (c), (d)) and the example texts. Each picked mnemonic becomes its sense's one live `bn-BD` mnemonic,
 * with `reviewed_by` / `reviewed_at`; the sense's previous live one goes back to
 * draft FIRST, because `mnemonics_one_live` is checked per statement, not deferred.
 *
 * Approve first asks `liveGaps` (the engine's `wordLiveGaps`, NQ5) about the word as
 * approve would make it live, read under the row lock; any gap refuses it
 * (`not_ready`) and nothing is written. Both decisions set the word's
 * `reviewed_by` / `reviewed_at` / `reviewer_note` (DBQ12 (a), `0015`) beside the audit
 * row, so the two always agree.
 */
export async function reviewWord(
  db: Database,
  a: {
    readonly wordId: string;
    readonly decision: 'approve' | 'reject';
    readonly expectedUpdatedAt: string;
    readonly mnemonicIds: readonly string[];
    readonly note: string | null;
    readonly actor: WordActor;
    /** What keeps the word from going live; empty lets approve through. */
    readonly liveGaps: (word: WordLiveSnapshot) => readonly FieldProblem[];
  },
): Promise<WordReviewOutcome> {
  return db.transaction(async (tx) => {
    const [w] = await tx
      .select({
        status: words.status,
        updatedAt: words.updatedAt,
        cefr: words.cefr,
        band: words.band,
        ipaUs: words.ipaUs,
        audioGbId: words.audioGbId,
        audioUsId: words.audioUsId,
      })
      .from(words)
      .where(eq(words.id, a.wordId))
      .for('update');
    if (w === undefined) return { kind: 'not_found' };
    if (w.status !== 'in_review' || !sameInstant(w.updatedAt, a.expectedUpdatedAt)) {
      return { kind: 'stale', status: w.status, updatedAt: w.updatedAt };
    }

    let before: Record<string, unknown> = { status: w.status };
    let after: Record<string, unknown>;
    let status: ContentStatusValue;

    if (a.decision === 'reject') {
      status = 'draft';
      after = { status, note: a.note };
    } else {
      status = 'live';
      const senses = await tx
        .select({ id: wordSenses.id, status: wordSenses.status })
        .from(wordSenses)
        .where(eq(wordSenses.wordId, a.wordId))
        .orderBy(asc(wordSenses.ordinal));
      const kept = senses.filter((s) => s.status !== 'archived').map((s) => s.id);

      const picks =
        a.mnemonicIds.length === 0
          ? []
          : await tx
              .select({ id: mnemonics.id, senseId: mnemonics.senseId, status: mnemonics.status })
              .from(mnemonics)
              .where(
                and(
                  inArray(mnemonics.id, [...a.mnemonicIds]),
                  eq(mnemonics.locale, CONTENT_LOCALE.bn),
                ),
              );
      const pickById = new Map(picks.map((p) => [p.id, p]));
      const fields: FieldProblem[] = [];
      const pickedSenses = new Set<string>();
      a.mnemonicIds.forEach((id, i) => {
        const p = pickById.get(id);
        if (p === undefined || p.status === 'archived' || !kept.includes(p.senseId)) {
          fields.push({ path: `mnemonicIds.${i}`, code: 'not_on_word' });
          return;
        }
        if (pickedSenses.has(p.senseId)) {
          fields.push({ path: `mnemonicIds.${i}`, code: 'one_per_sense' });
          return;
        }
        pickedSenses.add(p.senseId);
      });
      if (fields.length > 0) return { kind: 'invalid', fields };

      // NQ5: judged here, under the lock and before any write, after the picks are
      // known to be this word's.
      const missing = a.liveGaps(await liveSnapshot(tx, a.wordId, w, senses));
      if (missing.length > 0) return { kind: 'not_ready', missing };

      const sensesPicked = [...pickedSenses];
      const replaced =
        sensesPicked.length === 0
          ? []
          : await tx
              .update(mnemonics)
              .set({ status: 'draft' })
              .where(
                and(
                  inArray(mnemonics.senseId, sensesPicked),
                  eq(mnemonics.locale, CONTENT_LOCALE.bn),
                  eq(mnemonics.status, 'live'),
                  notInArray(mnemonics.id, [...a.mnemonicIds]),
                ),
              )
              .returning({ id: mnemonics.id });
      if (a.mnemonicIds.length > 0) {
        await tx
          .update(mnemonics)
          .set({ status: 'live', reviewedBy: a.actor.actorId, reviewedAt: sql`now()` })
          .where(inArray(mnemonics.id, [...a.mnemonicIds]));
      }

      const sensesLive =
        kept.length === 0
          ? []
          : await tx
              .update(wordSenses)
              .set({ status: 'live' })
              .where(
                and(
                  inArray(wordSenses.id, kept),
                  inArray(wordSenses.status, ['draft', 'in_review']),
                ),
              )
              .returning({ id: wordSenses.id });
      const examplesLive =
        kept.length === 0
          ? []
          : await tx
              .update(wordExamples)
              .set({ status: 'live' })
              .where(
                and(
                  inArray(wordExamples.senseId, kept),
                  inArray(wordExamples.status, ['draft', 'in_review']),
                ),
              )
              .returning({ id: wordExamples.id });
      const liveExampleIds =
        kept.length === 0
          ? []
          : (
              await tx
                .select({ id: wordExamples.id })
                .from(wordExamples)
                .where(and(inArray(wordExamples.senseId, kept), eq(wordExamples.status, 'live')))
            ).map((e) => e.id);
      if (kept.length > 0) {
        await tx
          .update(translations)
          .set({ status: 'live', updatedBy: a.actor.actorId, updatedAt: sql`now()` })
          .where(
            and(
              eq(translations.locale, CONTENT_LOCALE.bn),
              ne(translations.status, 'live'),
              or(
                and(
                  eq(translations.entityType, SENSE_GLOSS.entityType),
                  inArray(translations.field, SENSE_FIELDS),
                  inArray(translations.entityId, kept),
                ),
                liveExampleIds.length === 0
                  ? sql`false`
                  : and(
                      eq(translations.entityType, EXAMPLE_TEXT.entityType),
                      eq(translations.field, EXAMPLE_TEXT.field),
                      inArray(translations.entityId, liveExampleIds),
                    ),
              ),
            ),
          );
      }
      before = { ...before, replacedMnemonicIds: replaced.map((r) => r.id) };
      after = {
        status,
        mnemonicIds: [...a.mnemonicIds],
        note: a.note,
        sensesLive: sensesLive.map((s) => s.id),
        examplesLive: examplesLive.map((e) => e.id),
      };
    }

    const [changed] = await tx
      .update(words)
      .set({
        status,
        reviewedBy: a.actor.actorId,
        reviewedAt: sql`now()`,
        reviewerNote: a.note,
        updatedAt: sql`now()`,
      })
      .where(eq(words.id, a.wordId))
      .returning({ updatedAt: words.updatedAt });
    const [row] = await tx
      .insert(auditLog)
      .values({
        actorId: a.actor.actorId,
        action: a.decision === 'approve' ? 'word.approve' : 'word.reject',
        entityType: 'word',
        entityId: a.wordId,
        before,
        after,
        ip: a.actor.ip,
        userAgent: a.actor.userAgent,
      })
      .returning({ createdAt: auditLog.createdAt });
    if (changed === undefined || row === undefined) throw new Error('word review wrote no row');
    return {
      kind: 'reviewed',
      status,
      updatedAt: changed.updatedAt,
      review: { decision: a.decision, at: row.createdAt, by: a.actor.actorId, note: a.note },
    };
  });
}

/**
 * The word as approve would judge it (NQ5): every sense in ordinal order and every
 * example in ordinal order — the indices the editor shows — with their `bn-BD` texts in
 * any status, since approve makes them live.
 */
export interface WordLiveSnapshot {
  readonly cefr: string | null;
  readonly band: string | null;
  readonly ipaUs: string | null;
  readonly audioGbId: string | null;
  readonly audioUsId: string | null;
  readonly packCount: number;
  readonly senses: readonly {
    readonly status: ContentStatusValue;
    /** `gloss` then `gloss_2` (`06` DBQ12 (d)), each when present: 0 to 2 long. */
    readonly glossesBn: readonly string[];
    readonly examples: readonly {
      readonly status: ContentStatusValue;
      readonly textBn: string | null;
      readonly audioId: string | null;
    }[];
  }[];
}

/**
 * The word as `wordLiveGaps` judges it, or null for no such word — for a move to live
 * that is not the editor's approve (`PATCH /v1/admin/content/word/{id}/status`, NQ5).
 */
export async function loadWordLiveSnapshot(
  db: Database,
  wordId: string,
): Promise<WordLiveSnapshot | null> {
  const [w] = await db
    .select({
      cefr: words.cefr,
      band: words.band,
      ipaUs: words.ipaUs,
      audioGbId: words.audioGbId,
      audioUsId: words.audioUsId,
    })
    .from(words)
    .where(eq(words.id, wordId));
  if (w === undefined) return null;
  const senses = await db
    .select({ id: wordSenses.id, status: wordSenses.status })
    .from(wordSenses)
    .where(eq(wordSenses.wordId, wordId))
    .orderBy(asc(wordSenses.ordinal));
  return liveSnapshot(db, wordId, w, senses);
}

/** Three reads whatever the word's size, none per sense (`06 §3`). */
async function liveSnapshot(
  tx: Database | Tx,
  wordId: string,
  w: Pick<WordLiveSnapshot, 'cefr' | 'band' | 'ipaUs' | 'audioGbId' | 'audioUsId'>,
  senses: readonly { readonly id: string; readonly status: ContentStatusValue }[],
): Promise<WordLiveSnapshot> {
  const senseIds = senses.map((s) => s.id);
  const examples =
    senseIds.length === 0
      ? []
      : await tx
          .select({
            id: wordExamples.id,
            senseId: wordExamples.senseId,
            status: wordExamples.status,
            audioId: wordExamples.audioId,
          })
          .from(wordExamples)
          .where(inArray(wordExamples.senseId, senseIds))
          .orderBy(asc(wordExamples.senseId), asc(wordExamples.ordinal));
  const bn = await readBn(
    tx,
    senseIds,
    examples.map((e) => e.id),
  );
  const [packs] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(wordPackItems)
    .where(eq(wordPackItems.wordId, wordId));
  return {
    cefr: w.cefr,
    band: w.band,
    ipaUs: w.ipaUs,
    audioGbId: w.audioGbId,
    audioUsId: w.audioUsId,
    packCount: packs?.n ?? 0,
    senses: senses.map((s) => {
      const glosses = [SENSE_GLOSS, SENSE_GLOSS_2].flatMap((t) => {
        const g = bn.get(textKey(t, s.id));
        return g === undefined ? [] : [g];
      });
      return {
        status: s.status,
        glossesBn: glosses,
        examples: examples
          .filter((e) => e.senseId === s.id)
          .map((e) => ({
            status: e.status,
            textBn: bn.get(textKey(EXAMPLE_TEXT, e.id)) ?? null,
            audioId: e.audioId,
          })),
      };
    }),
  };
}
