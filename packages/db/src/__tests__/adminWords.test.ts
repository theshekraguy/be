import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createDb, type Database } from '../client.js';
import { translations } from '../schema/translations.js';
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
  type WordLiveSnapshot,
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
  /** The gate let through: these tests are about what approve writes, not NQ5. */
  const ready = () => [];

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
      liveGaps: ready,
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
    // DBQ12 (a): the word carries the same who / when / note as the audit row.
    expect(state.review).toMatchObject({ reviewedBy: actorId, reviewerNote: null });
    expect(Date.parse(state.review.reviewedAt ?? '')).toBe(
      Date.parse(out.kind === 'reviewed' ? out.review.at : ''),
    );
    expect(await reviewWord(db, { ...base, mnemonicIds: [] })).toMatchObject({
      kind: 'stale',
      status: 'live',
    });
    expect(await reviewWord(db, { ...base, wordId: randomUUID(), mnemonicIds: [] })).toEqual({
      kind: 'not_found',
    });
  });

  it('approves with no pick and keeps the live mnemonic a sense already has', async () => {
    const w = await seedReviewWord(db, { liveMnemonic: true });
    const at = (await loadAdminWord(db, w.wordId))?.updatedAt as string;
    const out = await reviewWord(db, {
      wordId: w.wordId,
      decision: 'approve',
      expectedUpdatedAt: at,
      mnemonicIds: [],
      note: 'kept',
      actor: actor(),
      liveGaps: ready,
    });
    expect(out).toMatchObject({ kind: 'reviewed', status: 'live' });
    const state = await inspectReviewWord(db, w);
    expect(state.liveMnemonicIds).toEqual([w.liveMnemonicId]);
    expect(state.review).toMatchObject({ reviewedBy: actorId, reviewerNote: 'kept' });
    const [row] = await pageAudit(db, {
      limit: 10,
      after: null,
      entityId: w.wordId,
      action: 'word.approve',
    });
    expect(row?.before).toEqual({ status: 'in_review', replacedMnemonicIds: [] });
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
      // A rejection is never gated: it makes nothing live.
      liveGaps: () => [{ path: 'senses', code: 'no_sense' }],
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
    expect((await inspectReviewWord(db, w)).review).toMatchObject({
      reviewedBy: actorId,
      reviewerNote: 'too literary',
    });
  });

  it('refuses approve with the gaps the gate names, judging the word under the lock, and writes nothing (NQ5)', async () => {
    const w = await seedReviewWord(db, { liveMnemonic: true });
    const at = (await loadAdminWord(db, w.wordId))?.updatedAt as string;
    const seen: WordLiveSnapshot[] = [];
    const gap = { path: 'senses.0.glossBn', code: 'too_few_glosses' };
    const out = await reviewWord(db, {
      wordId: w.wordId,
      decision: 'approve',
      expectedUpdatedAt: at,
      mnemonicIds: [w.mnemonicIds[0]],
      note: 'looks fine',
      actor: actor(),
      liveGaps: (word) => {
        seen.push(word);
        return [gap];
      },
    });
    expect(out).toEqual({ kind: 'not_ready', missing: [gap] });
    // The word as approve would make it live: ONE stored gloss (DBQ12 (d)), the
    // examples in ordinal order with their Bangla texts in any status, one pack.
    expect(seen).toEqual([
      {
        cefr: 'B2',
        band: 'medium',
        ipaUs: null,
        audioGbId: null,
        audioUsId: null,
        packCount: 1,
        senses: [
          {
            status: 'draft',
            glossesBn: ['অনিচ্ছুক'],
            examples: [
              { status: 'draft', textBn: 'সে কথা বলতে অনিচ্ছুক ছিল।', audioId: null },
              { status: 'draft', textBn: null, audioId: null },
            ],
          },
        ],
      },
    ]);

    const row = await loadAdminWord(db, w.wordId);
    expect(row?.status).toBe('in_review');
    expect(row?.updatedAt).toBe(at);
    expect(row?.lastReview).toBeNull();
    const state = await inspectReviewWord(db, w);
    expect(state.liveMnemonicIds).toEqual([w.liveMnemonicId]);
    expect(state.texts.map((t) => t.status)).toEqual(['draft', 'draft']);
    expect(state.review).toEqual({ reviewedBy: null, reviewedAt: null, reviewerNote: null });
    expect(
      await pageAudit(db, { limit: 10, after: null, entityId: w.wordId, action: 'word.approve' }),
    ).toEqual([]);
  });

  it('adds a second gloss and a BD-error note as their own rows, audited, and approve makes them live (DBQ12 (c), (d))', async () => {
    const w = await seedReviewWord(db);
    const at = (await loadAdminWord(db, w.wordId))?.updatedAt as string;
    expect(
      await updateAdminWord(db, {
        wordId: w.wordId,
        expectedUpdatedAt: at,
        mayEdit: anyone,
        edit: {
          senses: [
            { id: w.senseId, glossBn2: 'রাজি নয়', bdErrorNote: 'অনেকে reluctant for বলে।' },
          ],
          examples: [],
        },
        actor: actor(),
      }),
    ).toEqual({ kind: 'changed' });
    const row = await loadAdminWord(db, w.wordId);
    expect(row?.senses[0]).toMatchObject({
      glossBn: 'অনিচ্ছুক',
      glossBn2: 'রাজি নয়',
      bdErrorNote: 'অনেকে reluctant for বলে।',
    });
    const [edit] = await pageAudit(db, {
      limit: 10,
      after: null,
      entityId: w.wordId,
      action: 'word.edit',
    });
    expect(edit?.before).toEqual({
      senses: { [w.senseId]: { glossBn2: null, bdErrorNote: null } },
    });
    expect(edit?.after).toEqual({
      senses: { [w.senseId]: { glossBn2: 'রাজি নয়', bdErrorNote: 'অনেকে reluctant for বলে।' } },
    });

    // The gate sees both glosses; approve makes every Bangla text of the sense live.
    const seen: WordLiveSnapshot[] = [];
    const out = await reviewWord(db, {
      wordId: w.wordId,
      decision: 'approve',
      expectedUpdatedAt: row?.updatedAt as string,
      mnemonicIds: [],
      note: null,
      actor: actor(),
      liveGaps: (word) => {
        seen.push(word);
        return [];
      },
    });
    expect(out).toMatchObject({ kind: 'reviewed', status: 'live' });
    expect(seen[0]?.senses[0]?.glossesBn).toEqual(['অনিচ্ছুক', 'রাজি নয়']);
    const live = await db
      .select({ field: translations.field, status: translations.status })
      .from(translations)
      .where(eq(translations.entityId, w.senseId))
      .orderBy(translations.field);
    expect(live).toEqual([
      { field: 'bd_error_note', status: 'live' },
      { field: 'gloss', status: 'live' },
      { field: 'gloss_2', status: 'live' },
    ]);
  });

  it('edits the word family as a whole list, audited, and a same list is no change (CSQ15)', async () => {
    const w = await seedReviewWord(db, { wordFamily: ['reluctance (n)'] });
    const first = await loadAdminWord(db, w.wordId);
    expect(first?.wordFamily).toEqual(['reluctance (n)']);
    const edit = (wordFamily: string[], expectedUpdatedAt: string) =>
      updateAdminWord(db, {
        wordId: w.wordId,
        expectedUpdatedAt,
        mayEdit: anyone,
        edit: { senses: [], examples: [], wordFamily },
        actor: actor(),
      });
    expect(await edit(['reluctance (n)', 'reluctantly (adv)'], first?.updatedAt as string)).toEqual(
      { kind: 'changed' },
    );
    const second = await loadAdminWord(db, w.wordId);
    expect(second?.wordFamily).toEqual(['reluctance (n)', 'reluctantly (adv)']);
    expect(
      await edit(['reluctance (n)', 'reluctantly (adv)'], second?.updatedAt as string),
    ).toEqual({ kind: 'unchanged' });
    const audit = await pageAudit(db, {
      limit: 10,
      after: null,
      entityId: w.wordId,
      action: 'word.edit',
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]?.before).toEqual({ wordFamily: ['reluctance (n)'] });
    expect(audit[0]?.after).toEqual({ wordFamily: ['reluctance (n)', 'reluctantly (adv)'] });
  });
});
