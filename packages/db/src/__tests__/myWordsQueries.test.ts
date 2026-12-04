import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { seedLearner, seedMvp } from '../seed/mvp.js';
import { seedVocabCard, seedVocabPack } from '../seed/vocab.js';
import {
  captureMyWord,
  findCapturedAmong,
  findLiveWordsByLemmas,
  findMyWord,
  listCapturedWordIds,
  listMyWords,
  removeMyWord,
  type CaptureArgs,
} from '../queries/myWords.js';
import { listLiveWordContent } from '../queries/vocab.js';
import { srsCards, userWords } from '../schema/learning.js';

/**
 * My Words' queries (T-046) against a REAL Postgres; skips loudly without one. Owner
 * scoping, one capture per word, the `user_words` mark, keyset order, and removal that
 * leaves the SRS card alone (I4).
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('myWordsQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

const T = (n: number): string => new Date(Date.UTC(2026, 11, 4, 10, 0, n)).toISOString();
/** Letters only, so a seeded lemma is a word `normaliseCapture` accepts. */
const letters = (): string =>
  [...randomUUID().replace(/-/g, '').slice(0, 10)]
    .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
    .join('');

describeDb('my words queries', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 4 });
    await seedMvp(db);
  }, 60_000);

  async function learner(): Promise<string> {
    return seedLearner(db, randomUUID());
  }

  async function words(n: number, opts: { live?: boolean } = {}) {
    const tag = letters();
    const lemmas = Array.from({ length: n }, (_, i) => `${tag}${String.fromCharCode(97 + i)}`);
    const pack = await seedVocabPack(db, {
      slug: `mw-${tag}`,
      packType: 'frequency',
      words: lemmas.map((lemma, i) => ({
        lemma,
        ordinal: i + 1,
        ...(opts.live === false ? { wordStatus: 'draft' as const } : {}),
      })),
    });
    return { lemmas, ...pack };
  }

  const args = (userId: string, over: Partial<CaptureArgs> = {}): CaptureArgs => ({
    id: randomUUID(),
    userId,
    rawInput: 'Zarf',
    normalised: 'zarf',
    source: 'typed',
    contextSentence: null,
    wordId: null,
    now: T(0),
    ...over,
  });

  it('finds live words by lemma, and not draft ones', async () => {
    const live = await words(2);
    const draft = await words(1, { live: false });
    const found = await findLiveWordsByLemmas(db, [...live.lemmas, ...draft.lemmas, 'nope']);
    expect([...found.keys()].sort()).toEqual([...live.lemmas].sort());
    expect(found.get(live.lemmas[0]!)).toBe(live.wordIds[0]);
  });

  it('hydrates a live word with its first sense content', async () => {
    const w = await words(1);
    const content = await listLiveWordContent(db, w.wordIds);
    expect(content.get(w.wordIds[0]!)).toMatchObject({
      lemma: w.lemmas[0],
      senseId: w.senseIds[0],
      glossBn: `${w.lemmas[0]}-bn`,
    });
  });

  it('stores a matched capture once and marks user_words', async () => {
    const userId = await learner();
    const w = await words(1);
    const wordId = w.wordIds[0]!;
    const first = await captureMyWord(db, args(userId, { wordId, normalised: w.lemmas[0]! }));
    expect(first.kind).toBe('created');
    if (first.kind !== 'created') return;
    expect(first.row).toMatchObject({ status: 'matched', wordId, createdAt: T(0) });

    const [mark] = await db
      .select()
      .from(userWords)
      .where(and(eq(userWords.userId, userId), eq(userWords.wordId, wordId)));
    expect(mark).toMatchObject({ captureSource: 'typed' });
    expect(mark?.capturedAt).not.toBeNull();

    // Another surface form of the same word, under a new id: the first capture back.
    const again = await captureMyWord(
      db,
      args(userId, { wordId, normalised: `${w.lemmas[0]}s`, now: T(5) }),
    );
    expect(again).toEqual({ kind: 'existing', row: first.row });
    expect(await listMyWords(db, { userId, limit: 10, after: null })).toHaveLength(1);
  });

  it('stores a pending capture once per text, queued, with no word', async () => {
    const userId = await learner();
    const a = await captureMyWord(db, args(userId));
    expect(a.kind === 'created' && a.row.status).toBe('queued');
    const b = await captureMyWord(db, args(userId, { rawInput: 'ZARF!' }));
    expect(b.kind).toBe('existing');
    const c = await captureMyWord(db, args(userId, { normalised: 'zarfs' }));
    expect(c.kind).toBe('created');
  });

  it('replays the same id as existing, and refuses another learner the id', async () => {
    const owner = await learner();
    const other = await learner();
    const capture = args(owner);
    await captureMyWord(db, capture);
    expect((await captureMyWord(db, capture)).kind).toBe('existing');
    expect(await captureMyWord(db, { ...capture, userId: other })).toEqual({ kind: 'foreign' });
    expect(await findMyWord(db, other, capture.id)).toBeNull();
    expect(await findMyWord(db, owner, capture.id)).not.toBeNull();
  });

  it('lists newest first with a keyset that neither skips nor repeats', async () => {
    const userId = await learner();
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const id = randomUUID();
      ids.push(id);
      // Two share a timestamp, so the id tie-break is exercised.
      await captureMyWord(
        db,
        args(userId, { id, normalised: `word${'x'.repeat(i)}`, now: T(i === 4 ? 3 : i) }),
      );
    }
    const seen: string[] = [];
    let after = null;
    for (;;) {
      const page = await listMyWords(db, { userId, limit: 2, after });
      seen.push(...page.map((r) => r.id));
      const last = page.at(-1);
      if (page.length < 2 || last === undefined) break;
      after = { createdAt: last.createdAt, id: last.id };
    }
    expect(new Set(seen).size).toBe(5);
    expect(seen[seen.length - 1]).toBe(ids[0]);
  });

  it('removes a capture, clears the mark, and leaves the SRS card', async () => {
    const userId = await learner();
    const other = await learner();
    const w = await words(1);
    const wordId = w.wordIds[0]!;
    const capture = args(userId, { wordId, normalised: w.lemmas[0]! });
    await captureMyWord(db, capture);
    const cardId = await seedVocabCard(db, { userId, senseId: w.senseIds[0]!, scheduledDays: 3 });

    expect(await removeMyWord(db, other, capture.id)).toBe(false);
    expect(await removeMyWord(db, userId, capture.id)).toBe(true);
    expect(await removeMyWord(db, userId, capture.id)).toBe(false);

    const [mark] = await db
      .select()
      .from(userWords)
      .where(and(eq(userWords.userId, userId), eq(userWords.wordId, wordId)));
    expect(mark).toMatchObject({ captureSource: null, capturedAt: null });
    const [card] = await db.select().from(srsCards).where(eq(srsCards.id, cardId));
    expect(card).toBeDefined();

    // Captured again later: marked again.
    await captureMyWord(db, args(userId, { wordId, normalised: w.lemmas[0]!, now: T(9) }));
    expect(await findCapturedAmong(db, userId, [wordId])).toEqual(new Set([wordId]));
  });

  it('lists captured words oldest first, matched only', async () => {
    const userId = await learner();
    const w = await words(2);
    await captureMyWord(db, args(userId, { wordId: w.wordIds[1]!, normalised: 'b', now: T(1) }));
    await captureMyWord(db, args(userId, { normalised: 'pending', now: T(2) }));
    await captureMyWord(db, args(userId, { wordId: w.wordIds[0]!, normalised: 'a', now: T(3) }));
    expect(await listCapturedWordIds(db, userId)).toEqual([w.wordIds[1], w.wordIds[0]]);
  });
});
