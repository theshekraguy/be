/**
 * Vocabulary pack fixtures for integration tests (AQ29). Not product content —
 * real packs come from the content pipeline (I5/I6).
 */
import { randomUUID } from 'node:crypto';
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
import { srsCards } from '../schema/learning.js';
import { translations } from '../schema/translations.js';

export interface SeededVocabPack {
  readonly packId: string;
  readonly slug: string;
  readonly packType: string;
  readonly wordIds: readonly string[];
  readonly senseIds: readonly string[];
}

export async function seedVocabPack(
  db: Database,
  opts: {
    readonly slug: string;
    readonly packType: string;
    readonly ordinal?: number;
    readonly status?: 'draft' | 'live';
    readonly title?: { readonly bn: string; readonly en: string };
    readonly words: readonly {
      readonly lemma: string;
      readonly ordinal: number;
      readonly withMnemonic?: boolean;
      /** A second Bangla gloss (`gloss_2`, P138). */
      readonly glossBn2?: string;
      /** The example's Bangla translation. */
      readonly exampleBn?: string;
      readonly senseStatus?: 'draft' | 'live';
      readonly wordStatus?: 'draft' | 'live';
    }[];
  },
): Promise<SeededVocabPack> {
  const packId = randomUUID();
  await db.insert(wordPacks).values({
    id: packId,
    slug: opts.slug,
    packType: opts.packType,
    titleKey: `pack.${opts.slug}`,
    ordinal: opts.ordinal ?? 0,
    status: opts.status ?? 'live',
  });

  if (opts.title !== undefined && (opts.status ?? 'live') === 'live') {
    for (const [locale, value] of [
      [CONTENT_LOCALE.bn, opts.title.bn],
      [CONTENT_LOCALE.en, opts.title.en],
    ] as const) {
      await db.insert(translations).values({
        entityType: 'word_pack',
        entityId: packId,
        locale,
        field: 'title',
        value,
        status: 'live',
      });
    }
  }

  const wordIds: string[] = [];
  const senseIds: string[] = [];
  for (const w of opts.words) {
    const wordId = randomUUID();
    const senseId = randomUUID();
    await db.insert(words).values({
      id: wordId,
      lemma: w.lemma,
      pos: ['noun'],
      cefr: 'A1',
      band: 'beginner',
      ipaGb: `/${w.lemma}/`,
      status: w.wordStatus ?? 'live',
    });
    await db.insert(wordSenses).values({
      id: senseId,
      wordId,
      ordinal: 1,
      pos: 'noun',
      defSimpleEn: `A simple definition of ${w.lemma}.`,
      status: w.senseStatus ?? 'live',
    });
    await db.insert(wordPackItems).values({
      packId,
      wordId,
      ordinal: w.ordinal,
    });
    await db.insert(translations).values({
      entityType: 'word_sense',
      entityId: senseId,
      locale: CONTENT_LOCALE.bn,
      field: 'gloss',
      value: `${w.lemma}-bn`,
      status: 'live',
    });
    if (w.glossBn2 !== undefined) {
      await db.insert(translations).values({
        entityType: 'word_sense',
        entityId: senseId,
        locale: CONTENT_LOCALE.bn,
        field: 'gloss_2',
        value: w.glossBn2,
        status: 'live',
      });
    }
    const [example] = await db
      .insert(wordExamples)
      .values({
        senseId,
        ordinal: 1,
        textEn: `Example with ${w.lemma}.`,
        status: 'live',
      })
      .returning({ id: wordExamples.id });
    if (w.exampleBn !== undefined && example !== undefined) {
      await db.insert(translations).values({
        entityType: 'word_example',
        entityId: example.id,
        locale: CONTENT_LOCALE.bn,
        field: 'text',
        value: w.exampleBn,
        status: 'live',
      });
    }
    if (w.withMnemonic === true) {
      await db.insert(mnemonics).values({
        senseId,
        locale: CONTENT_LOCALE.bn,
        technique: 'sound_alike',
        body: `${w.lemma} মনে রাখো`,
        status: 'live',
      });
    }
    wordIds.push(wordId);
    senseIds.push(senseId);
  }

  return { packId, slug: opts.slug, packType: opts.packType, wordIds, senseIds };
}

/** A word-sense card for progress tests. */
export async function seedVocabCard(
  db: Database,
  opts: {
    readonly userId: string;
    readonly senseId: string;
    readonly scheduledDays: number | null;
  },
): Promise<string> {
  const id = randomUUID();
  await db.insert(srsCards).values({
    id,
    userId: opts.userId,
    targetType: 'word_sense',
    wordSenseId: opts.senseId,
    direction: 'recognition',
    state: opts.scheduledDays !== null && opts.scheduledDays >= 21 ? 'review' : 'learning',
    scheduledDays: opts.scheduledDays,
    reps: 1,
    lapses: 0,
  });
  return id;
}
