import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { seedAdmin } from '../queries/admin.js';
import { loadAdminWord, reviewWord } from '../queries/adminWords.js';
import { listApprovedWords } from '../queries/contentExport.js';
import { words } from '../schema/curriculum.js';
import { seedReviewWord } from '../seed/reviewWord.js';

/** `05b-export`'s read (CSQ10) against a REAL Postgres; skips loudly without one. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('contentExport.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

describeDb('listApprovedWords', () => {
  let db: Database;
  let actorId: string;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    actorId = await seedAdmin(db, {
      email: `export-${randomUUID()}@example.com`,
      passwordHash: 'h',
      role: 'owner',
    });
  }, 60_000);

  async function decide(
    wordId: string,
    decision: 'approve' | 'reject',
    mnemonicIds: readonly string[] = [],
  ): Promise<void> {
    const row = await loadAdminWord(db, wordId);
    const out = await reviewWord(db, {
      wordId,
      decision,
      expectedUpdatedAt: row?.updatedAt as string,
      mnemonicIds,
      note: decision === 'reject' ? 'needs work' : null,
      actor: { actorId, ip: null, userAgent: 'vitest' },
      // The export reads what approve wrote; NQ5's gate is the admin tests' concern.
      liveGaps: () => [],
    });
    expect(out.kind).toBe('reviewed');
  }

  it('returns an approved word whole: live senses, both glosses, BD note, examples, candidates, packs, family', async () => {
    const w = await seedReviewWord(db, {
      glossBn2: 'রাজি নয়',
      bdErrorNote: 'অনেকে reluctant for বলে।',
    });
    await db
      .update(words)
      .set({ wordFamily: ['reluctance (noun)', 'reluctantly (adv)'], cefrjLevel: 'B2' })
      .where(eq(words.id, w.wordId));
    await decide(w.wordId, 'approve', [w.mnemonicIds[1]]);

    const found = (await listApprovedWords(db)).find((r) => r.id === w.wordId);
    expect(found).toMatchObject({
      lemma: w.lemma,
      pos: ['adj'],
      cefrjLevel: 'B2',
      frequencyRank: 4211,
      wordFamily: ['reluctance (noun)', 'reluctantly (adv)'],
      packs: [`pack-${w.packId}`],
    });
    expect(Number.isNaN(Date.parse(found?.reviewedAt ?? ''))).toBe(false);
    expect(found?.senses).toEqual([
      {
        id: w.senseId,
        ordinal: 1,
        pos: 'adj',
        defSimpleEn: 'not wanting to do something',
        glossBn: 'অনিচ্ছুক',
        glossBn2: 'রাজি নয়',
        bdErrorNote: 'অনেকে reluctant for বলে।',
        collocations: ['reluctant to admit'],
        examples: [
          { textEn: 'She was reluctant to speak.', textBn: 'সে কথা বলতে অনিচ্ছুক ছিল।' },
          { textEn: 'He gave a reluctant nod.', textBn: null },
        ],
        mnemonics: [
          { technique: 'sound_alike', body: 'candidate 1', live: false },
          { technique: 'sound_alike', body: 'candidate 2', live: true },
          { technique: 'sound_alike', body: 'candidate 3', live: false },
        ],
      },
    ]);
  });

  it('leaves out a word in review, a rejected one, and an approved one archived since', async () => {
    const inReview = await seedReviewWord(db);
    const rejected = await seedReviewWord(db);
    await decide(rejected.wordId, 'reject');
    const archived = await seedReviewWord(db);
    await decide(archived.wordId, 'approve');
    await db.update(words).set({ status: 'archived' }).where(eq(words.id, archived.wordId));
    // Approved, sent back for review and rejected: the newest review decides.
    const reRejected = await seedReviewWord(db);
    await decide(reRejected.wordId, 'approve');
    await db.update(words).set({ status: 'in_review' }).where(eq(words.id, reRejected.wordId));
    await decide(reRejected.wordId, 'reject');
    await db.update(words).set({ status: 'live' }).where(eq(words.id, reRejected.wordId));

    const ids = new Set((await listApprovedWords(db)).map((r) => r.id));
    for (const w of [inReview, rejected, archived, reRejected])
      expect(ids.has(w.wordId)).toBe(false);
  });
});
