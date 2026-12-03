import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { seedMvp } from '../seed/mvp.js';
import { inspectReviewWord, seedReviewWord } from '../seed/reviewWord.js';
import { pageAudit, seedAdmin } from '../queries/admin.js';
import {
  UNRANKED_WORD,
  countWordsByStatus,
  listWordQueue,
  loadAdminWord,
  reviewWord,
  updateAdminWord,
} from '../queries/adminWords.js';

/** The word editor's queries (T-071) against a REAL Postgres; skips loudly without one. */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('adminWords.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

describeDb('admin word queries', () => {
  let db: Database;
  let actorId: string;
  const actor = () => ({ actorId, ip: '10.0.0.1', userAgent: 'vitest' });
  const anyone = () => true;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
    actorId = await seedAdmin(db, {
      email: `words-${randomUUID()}@example.com`,
      passwordHash: 'h',
      role: 'owner',
    });
  }, 60_000);

  it('pages one status by rank then id, unranked last, and counts it', async () => {
    const a = await seedReviewWord(db, { frequencyRank: 1, status: 'archived' });
    const b = await seedReviewWord(db, { frequencyRank: 1, status: 'archived' });
    const c = await seedReviewWord(db, { frequencyRank: null, status: 'archived' });
    const all = [];
    let after = null;
    for (;;) {
      const page = await listWordQueue(db, { status: 'archived', limit: 2, after });
      all.push(...page);
      const last = page[page.length - 1];
      if (page.length < 2 || last === undefined) break;
      after = { rank: last.frequencyRank ?? UNRANKED_WORD, id: last.id };
    }
    const ids = all.map((w) => w.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(await countWordsByStatus(db, 'archived'));
    const [first, second] = [a.wordId, b.wordId].sort();
    expect(ids.indexOf(first as string)).toBeLessThan(ids.indexOf(second as string));
    expect(ids.indexOf(second as string)).toBeLessThan(ids.indexOf(c.wordId));
  });

  it('loads a word whole, and null for none', async () => {
    const w = await seedReviewWord(db, { liveMnemonic: true });
    const row = await loadAdminWord(db, w.wordId);
    expect(row?.senses[0]?.glossBn).toBe('অনিচ্ছুক');
    expect(row?.senses[0]?.mnemonics.map((m) => m.id)).toEqual([
      ...w.mnemonicIds,
      w.liveMnemonicId,
    ]);
    expect(row?.packs.map((p) => p.id)).toEqual([w.packId]);
    expect(row?.lastReview).toBeNull();
    expect(await loadAdminWord(db, randomUUID())).toBeNull();
  });

  it('edits: refuses an unknown word, a refused role, a stale version and a foreign id', async () => {
    const w = await seedReviewWord(db);
    const row = await loadAdminWord(db, w.wordId);
    const at = row?.updatedAt as string;
    const edit = { senses: [], examples: [], ipaUs: '/x/' };
    const base = { expectedUpdatedAt: at, mayEdit: anyone, edit, actor: actor() };

    expect(await updateAdminWord(db, { ...base, wordId: randomUUID() })).toEqual({
      kind: 'not_found',
    });
    expect(await updateAdminWord(db, { ...base, wordId: w.wordId, mayEdit: () => false })).toEqual({
      kind: 'forbidden',
      status: 'in_review',
    });
    expect(
      await updateAdminWord(db, {
        ...base,
        wordId: w.wordId,
        expectedUpdatedAt: '2020-01-01T00:00:00.000Z',
      }),
    ).toMatchObject({ kind: 'stale', status: 'in_review' });
    expect(
      await updateAdminWord(db, {
        ...base,
        wordId: w.wordId,
        edit: { senses: [{ id: randomUUID() }], examples: [{ id: randomUUID() }] },
      }),
    ).toEqual({
      kind: 'invalid',
      fields: [
        { path: 'senses.0.id', code: 'not_on_word' },
        { path: 'examples.0.id', code: 'not_on_word' },
      ],
    });
    // A value equal to the current one is no change: no write, no audit row.
    expect(
      await updateAdminWord(db, {
        ...base,
        wordId: w.wordId,
        edit: {
          senses: [{ id: w.senseId, defSimpleEn: 'not wanting to do something' }],
          examples: [{ id: w.exampleIds[0], textEn: 'She was reluctant to speak.' }],
          cefr: 'B2',
        },
      }),
    ).toEqual({ kind: 'unchanged' });
    expect(
      await pageAudit(db, { limit: 10, after: null, entityId: w.wordId, action: 'word.edit' }),
    ).toEqual([]);
  });

  it('edits an English example and adds a Bangla text, audited once', async () => {
    const w = await seedReviewWord(db);
    const at = (await loadAdminWord(db, w.wordId))?.updatedAt as string;
    expect(
      await updateAdminWord(db, {
        wordId: w.wordId,
        expectedUpdatedAt: at,
        mayEdit: anyone,
        edit: {
          band: 'advanced',
          senses: [{ id: w.senseId, defSimpleEn: 'unwilling' }],
          examples: [
            { id: w.exampleIds[0], textEn: 'She was unwilling.' },
            { id: w.exampleIds[1], textBn: 'সে মাথা নাড়ল।' },
          ],
        },
        actor: actor(),
      }),
    ).toEqual({ kind: 'changed' });
    const row = await loadAdminWord(db, w.wordId);
    expect(row?.band).toBe('advanced');
    expect(row?.senses[0]?.examples.map((e) => [e.textEn, e.textBn])).toEqual([
      ['She was unwilling.', 'সে কথা বলতে অনিচ্ছুক ছিল।'],
      ['He gave a reluctant nod.', 'সে মাথা নাড়ল।'],
    ]);
    const audit = await pageAudit(db, {
      limit: 10,
      after: null,
      entityId: w.wordId,
      action: 'word.edit',
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]?.before).toEqual({
      band: 'medium',
      senses: { [w.senseId]: { defSimpleEn: 'not wanting to do something' } },
      examples: {
        [w.exampleIds[0]]: { textEn: 'She was reluctant to speak.' },
        [w.exampleIds[1]]: { textBn: null },
      },
    });
  });

  it('approves with one live mnemonic per sense, or refuses and changes nothing', async () => {
    const w = await seedReviewWord(db, { liveMnemonic: true });
    const at = (await loadAdminWord(db, w.wordId))?.updatedAt as string;
    const base = {
      wordId: w.wordId,
      decision: 'approve' as const,
      expectedUpdatedAt: at,
      note: null,
      actor: actor(),
    };
    expect(
      await reviewWord(db, { ...base, mnemonicIds: [w.mnemonicIds[0], w.mnemonicIds[2]] }),
    ).toEqual({ kind: 'invalid', fields: [{ path: 'mnemonicIds.1', code: 'one_per_sense' }] });
    expect(await reviewWord(db, { ...base, mnemonicIds: [randomUUID()] })).toEqual({
      kind: 'invalid',
      fields: [{ path: 'mnemonicIds.0', code: 'not_on_word' }],
    });
    expect((await inspectReviewWord(db, w)).liveMnemonicIds).toEqual([w.liveMnemonicId]);

    const out = await reviewWord(db, { ...base, mnemonicIds: [w.mnemonicIds[2]] });
    expect(out).toMatchObject({ kind: 'reviewed', status: 'live' });
    const state = await inspectReviewWord(db, w);
    expect(state.liveMnemonicIds).toEqual([w.mnemonicIds[2]]);
    expect(state.texts.map((t) => t.status)).toEqual(['live', 'live']);
    expect((await loadAdminWord(db, w.wordId))?.lastReview).toMatchObject({
      decision: 'approve',
      by: actorId,
      note: null,
    });
    expect(await reviewWord(db, { ...base, mnemonicIds: [] })).toMatchObject({
      kind: 'stale',
      status: 'live',
    });
    expect(await reviewWord(db, { ...base, wordId: randomUUID(), mnemonicIds: [] })).toEqual({
      kind: 'not_found',
    });
  });

  it('rejects to draft with the note as the review record', async () => {
    const w = await seedReviewWord(db);
    const at = (await loadAdminWord(db, w.wordId))?.updatedAt as string;
    const out = await reviewWord(db, {
      wordId: w.wordId,
      decision: 'reject',
      expectedUpdatedAt: at,
      mnemonicIds: [],
      note: 'too literary',
      actor: actor(),
    });
    expect(out).toMatchObject({
      kind: 'reviewed',
      status: 'draft',
      review: { decision: 'reject', note: 'too literary' },
    });
    expect((await loadAdminWord(db, w.wordId))?.lastReview).toMatchObject({
      decision: 'reject',
      note: 'too literary',
    });
  });
});
