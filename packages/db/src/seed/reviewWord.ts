/**
 * A word awaiting review, as the content pipeline will land one (`21 §6`, `09 §3`
 * step 2): one sense with a `bn-BD` gloss, two examples (one with a Bangla
 * translation), three draft mnemonic candidates, one pack. Test fixture only — not
 * product content (I5/I6).
 */
import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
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
import { translations } from '../schema/translations.js';

export interface SeededReviewWord {
  readonly wordId: string;
  readonly lemma: string;
  readonly senseId: string;
  readonly exampleIds: readonly [string, string];
  /** Oldest first — the order the editor shows them, so `1/2/3` name these. */
  readonly mnemonicIds: readonly [string, string, string];
  readonly packId: string;
}

export async function seedReviewWord(
  db: Database,
  opts: {
    readonly lemma?: string;
    readonly status?: 'draft' | 'in_review' | 'live' | 'archived';
    readonly frequencyRank?: number | null;
    /** A fourth mnemonic, already live — a word coming back for a second review. */
    readonly liveMnemonic?: boolean;
    /** `words.word_family` (CSQ11); empty by default, as `0001`'s column default. */
    readonly wordFamily?: readonly string[];
    /** False: the pack is made but the word is not in it (`09 §4.1`'s pack item, NQ5). */
    readonly inPack?: boolean;
    /** A second gloss (`gloss_2`, DBQ12 (d)) and a BD-error note (DBQ12 (c)), as drafts. */
    readonly glossBn2?: string;
    readonly bdErrorNote?: string;
  } = {},
): Promise<SeededReviewWord & { readonly liveMnemonicId: string | null }> {
  const wordId = randomUUID();
  const senseId = randomUUID();
  const lemma = opts.lemma ?? `w-${wordId}`;
  await db.insert(words).values({
    id: wordId,
    lemma,
    pos: ['adj'],
    cefr: 'B2',
    band: 'medium',
    frequencyRank: opts.frequencyRank === undefined ? 4211 : opts.frequencyRank,
    ipaGb: '/rɪˈlʌktənt/',
    wordFamily: [...(opts.wordFamily ?? [])],
    status: opts.status ?? 'in_review',
  });
  await db.insert(wordSenses).values({
    id: senseId,
    wordId,
    ordinal: 1,
    pos: 'adj',
    defSimpleEn: 'not wanting to do something',
    collocations: ['reluctant to admit'],
    status: 'draft',
  });
  await db.insert(translations).values({
    entityType: 'word_sense',
    entityId: senseId,
    locale: CONTENT_LOCALE.bn,
    field: 'gloss',
    value: 'অনিচ্ছুক',
    status: 'draft',
  });
  for (const [field, value] of [
    ['gloss_2', opts.glossBn2],
    ['bd_error_note', opts.bdErrorNote],
  ] as const) {
    if (value === undefined) continue;
    await db.insert(translations).values({
      entityType: 'word_sense',
      entityId: senseId,
      locale: CONTENT_LOCALE.bn,
      field,
      value,
      status: 'draft',
    });
  }
  const exampleIds = [randomUUID(), randomUUID()] as const;
  await db.insert(wordExamples).values([
    { id: exampleIds[0], senseId, ordinal: 1, textEn: 'She was reluctant to speak.' },
    { id: exampleIds[1], senseId, ordinal: 2, textEn: 'He gave a reluctant nod.' },
  ]);
  await db.insert(translations).values({
    entityType: 'word_example',
    entityId: exampleIds[0],
    locale: CONTENT_LOCALE.bn,
    field: 'text',
    value: 'সে কথা বলতে অনিচ্ছুক ছিল।',
    status: 'draft',
  });

  // Distinct created_at so "oldest first" is the insertion order.
  const mnemonicIds = [randomUUID(), randomUUID(), randomUUID()] as const;
  const base = Date.UTC(2026, 0, 1);
  for (const [i, id] of mnemonicIds.entries()) {
    await db.insert(mnemonics).values({
      id,
      senseId,
      locale: CONTENT_LOCALE.bn,
      technique: 'sound_alike',
      body: `candidate ${i + 1}`,
      status: 'draft',
      createdAt: new Date(base + i * 1000).toISOString(),
    });
  }
  let liveMnemonicId: string | null = null;
  if (opts.liveMnemonic === true) {
    liveMnemonicId = randomUUID();
    await db.insert(mnemonics).values({
      id: liveMnemonicId,
      senseId,
      locale: CONTENT_LOCALE.bn,
      technique: 'story',
      body: 'the one learners see now',
      status: 'live',
      createdAt: new Date(base + 10_000).toISOString(),
    });
  }

  const packId = randomUUID();
  await db.insert(wordPacks).values({
    id: packId,
    slug: `pack-${packId}`,
    packType: 'frequency',
    titleKey: `pack.${packId}`,
    status: 'live',
  });
  if (opts.inPack !== false) await db.insert(wordPackItems).values({ packId, wordId, ordinal: 1 });

  return { wordId, lemma, senseId, exampleIds, mnemonicIds, packId, liveMnemonicId };
}

export interface ReviewWordState {
  /** The `bn-BD` texts of the sense and its examples, sense first. */
  readonly texts: readonly {
    readonly entityId: string;
    readonly status: string;
    readonly updatedBy: string | null;
  }[];
  readonly liveMnemonicIds: readonly string[];
  /** `words.reviewed_by` / `reviewed_at` / `reviewer_note` (DBQ12 (a), `0015`). */
  readonly review: {
    readonly reviewedBy: string | null;
    readonly reviewedAt: string | null;
    readonly reviewerNote: string | null;
  };
}

/** What a test needs to see that the API alone does not show. Test support only. */
export async function inspectReviewWord(
  db: Database,
  w: Pick<SeededReviewWord, 'wordId' | 'senseId' | 'exampleIds'>,
): Promise<ReviewWordState> {
  const ids = [w.senseId, ...w.exampleIds];
  const texts = await db
    .select({
      entityId: translations.entityId,
      status: translations.status,
      updatedBy: translations.updatedBy,
    })
    .from(translations)
    .where(and(inArray(translations.entityId, ids), eq(translations.locale, CONTENT_LOCALE.bn)));
  const live = await db
    .select({ id: mnemonics.id })
    .from(mnemonics)
    .where(and(eq(mnemonics.senseId, w.senseId), eq(mnemonics.status, 'live')));
  const [review] = await db
    .select({
      reviewedBy: words.reviewedBy,
      reviewedAt: words.reviewedAt,
      reviewerNote: words.reviewerNote,
    })
    .from(words)
    .where(eq(words.id, w.wordId));
  return {
    review: review ?? { reviewedBy: null, reviewedAt: null, reviewerNote: null },
    texts: [...texts].sort((a, b) => ids.indexOf(a.entityId) - ids.indexOf(b.entityId)),
    liveMnemonicIds: live.map((m) => m.id),
  };
}
