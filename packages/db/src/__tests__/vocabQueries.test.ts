import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { seedLearner, seedMvp } from '../seed/mvp.js';
import { seedVocabCard, seedVocabPack } from '../seed/vocab.js';
import {
  findLivePackBySlug,
  listLivePacks,
  listPackWords,
  listSenseCards,
} from '../queries/vocab.js';

/** Vocab pack reads against a REAL Postgres; skips loudly without one. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('vocabQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

describeDb('vocab pack queries', () => {
  let db: Database;
  const suffix = randomUUID().slice(0, 8);

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  it('lists live packs in type order and omits drafts', async () => {
    await seedVocabPack(db, {
      slug: `freq-${suffix}`,
      packType: 'frequency',
      ordinal: 2,
      title: { bn: 'ঘন', en: 'Freq' },
      words: [{ lemma: `alpha-${suffix}`, ordinal: 1 }],
    });
    await seedVocabPack(db, {
      slug: `func-${suffix}`,
      packType: 'function',
      ordinal: 1,
      title: { bn: 'কাজ', en: 'Func' },
      words: [{ lemma: `beta-${suffix}`, ordinal: 1 }],
    });
    await seedVocabPack(db, {
      slug: `draft-${suffix}`,
      packType: 'exam',
      status: 'draft',
      words: [{ lemma: `drafty-${suffix}`, ordinal: 1 }],
    });

    const packs = await listLivePacks(db);
    const slugs = packs.map((p) => p.slug);
    expect(slugs).toContain(`freq-${suffix}`);
    expect(slugs).toContain(`func-${suffix}`);
    expect(slugs).not.toContain(`draft-${suffix}`);
    const iFreq = slugs.indexOf(`freq-${suffix}`);
    const iFunc = slugs.indexOf(`func-${suffix}`);
    expect(iFreq).toBeLessThan(iFunc);
  });

  it('pages pack words by ordinal and skips words without a live sense', async () => {
    const pack = await seedVocabPack(db, {
      slug: `page-${suffix}`,
      packType: 'bd_context',
      title: { bn: 'পৃষ্ঠা', en: 'Page' },
      words: [
        { lemma: `w1-${suffix}`, ordinal: 1, withMnemonic: true },
        { lemma: `w2-${suffix}`, ordinal: 2 },
        { lemma: `w3-${suffix}`, ordinal: 3 },
        { lemma: `w4-${suffix}`, ordinal: 4, senseStatus: 'draft' },
      ],
    });
    const first = await listPackWords(db, { packId: pack.packId, limit: 2, after: null });
    expect(first.map((r) => r.lemma)).toEqual([`w1-${suffix}`, `w2-${suffix}`]);
    expect(first[0]?.mnemonic?.body).toContain('মনে রাখো');
    expect(first[1]?.mnemonic).toBeNull();

    const last = first[1];
    if (last === undefined) throw new Error('missing second row');
    const next = await listPackWords(db, {
      packId: pack.packId,
      limit: 2,
      after: { ordinal: last.ordinal, wordId: last.wordId },
    });
    expect(next.map((r) => r.lemma)).toEqual([`w3-${suffix}`]);
    expect(await findLivePackBySlug(db, `missing-${suffix}`)).toBeNull();
  });

  it('reads the learner sense cards for progress', async () => {
    const userId = await seedLearner(db, randomUUID());
    const pack = await seedVocabPack(db, {
      slug: `cards-${suffix}`,
      packType: 'exam',
      words: [{ lemma: `carded-${suffix}`, ordinal: 1 }],
    });
    const senseId = pack.senseIds[0];
    if (senseId === undefined) throw new Error('no sense');
    await seedVocabCard(db, { userId, senseId, scheduledDays: 5 });
    const cards = await listSenseCards(db, userId, [senseId]);
    expect(cards).toEqual([{ wordSenseId: senseId, scheduledDays: 5 }]);
  });
});
