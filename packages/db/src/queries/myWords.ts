/**
 * My Words (নিজের শব্দ) — ring 3. `02 §6.6`, `03 RV-4`, `06 §7.2`, T-046 (P121–P123).
 *
 * A capture is one `word_capture_requests` row: the learner's text, how it came in,
 * and — when it matched one of our live words — that word. A matched capture also
 * marks the learner's `user_words` row as captured. Nothing here decides what a
 * capture reads as (the engine's `normaliseCapture` / `lemmaCandidates` do) or what the
 * learner sees for it (`myWordState`).
 *
 * Captures are private (CLAUDE.md §10): every read and write is scoped by `user_id`,
 * and another learner's capture is indistinguishable from a missing one. A capture
 * takes the learner lock, so two devices adding the same word one after the other
 * store it once.
 */
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { words } from '../schema/curriculum.js';
import { userWords, wordCaptureRequests } from '../schema/learning.js';
import { lockLearner } from './completion.js';

const iso = (v: string): string => new Date(v).toISOString();

/** `word_capture_requests.status`'s CHECK (`06 §7.2`). */
export type CaptureStatusValue =
  'queued' | 'matched' | 'drafted' | 'approved' | 'rejected' | 'failed';

export interface CaptureRow {
  readonly id: string;
  readonly rawInput: string;
  /** The normalised text the learner gave (the engine's `normaliseCapture`). */
  readonly lemmaGuess: string;
  readonly source: string;
  readonly status: CaptureStatusValue;
  readonly wordId: string | null;
  readonly createdAt: string;
}

export interface CaptureCursor {
  readonly createdAt: string;
  readonly id: string;
}

const captureColumns = {
  id: wordCaptureRequests.id,
  userId: wordCaptureRequests.userId,
  rawInput: wordCaptureRequests.rawInput,
  lemmaGuess: wordCaptureRequests.lemmaGuess,
  source: wordCaptureRequests.source,
  status: wordCaptureRequests.status,
  wordId: wordCaptureRequests.wordId,
  createdAt: wordCaptureRequests.createdAt,
};

function toRow(r: {
  id: string;
  rawInput: string;
  lemmaGuess: string | null;
  source: string;
  status: string;
  wordId: string | null;
  createdAt: string;
}): CaptureRow {
  return {
    id: r.id,
    rawInput: r.rawInput,
    lemmaGuess: r.lemmaGuess ?? r.rawInput,
    source: r.source,
    status: r.status as CaptureStatusValue,
    wordId: r.wordId,
    createdAt: iso(r.createdAt),
  };
}

export interface CaptureArgs {
  /** The device's id for this capture. */
  readonly id: string;
  readonly userId: string;
  readonly rawInput: string;
  readonly normalised: string;
  readonly source: string;
  /** Our live word it matched, or null: stored as pending (`queued`). */
  readonly wordId: string | null;
  readonly now: string;
}

export type CaptureOutcome =
  | { readonly kind: 'created'; readonly row: CaptureRow }
  /** This id was already stored, or the learner already had this word (P122). */
  | { readonly kind: 'existing'; readonly row: CaptureRow }
  /** The id is another learner's. */
  | { readonly kind: 'foreign' };

/**
 * Stores a capture under the learner lock. A repeat — the same id again, or a word
 * the learner already has in My Words (the same live word, or the same pending text)
 * — returns the stored row and writes nothing.
 */
export async function captureMyWord(db: Database, args: CaptureArgs): Promise<CaptureOutcome> {
  return db.transaction(async (tx) => {
    await lockLearner(tx, args.userId);

    const [byId] = await tx
      .select(captureColumns)
      .from(wordCaptureRequests)
      .where(eq(wordCaptureRequests.id, args.id))
      .limit(1);
    if (byId !== undefined) {
      return byId.userId === args.userId
        ? { kind: 'existing', row: toRow(byId) }
        : { kind: 'foreign' };
    }

    const [same] = await tx
      .select(captureColumns)
      .from(wordCaptureRequests)
      .where(
        and(
          eq(wordCaptureRequests.userId, args.userId),
          args.wordId !== null
            ? eq(wordCaptureRequests.wordId, args.wordId)
            : and(
                isNull(wordCaptureRequests.wordId),
                eq(wordCaptureRequests.lemmaGuess, args.normalised),
              ),
        ),
      )
      .orderBy(asc(wordCaptureRequests.createdAt), asc(wordCaptureRequests.id))
      .limit(1);
    if (same !== undefined) return { kind: 'existing', row: toRow(same) };

    const matched = args.wordId !== null;
    const [inserted] = await tx
      .insert(wordCaptureRequests)
      .values({
        id: args.id,
        userId: args.userId,
        rawInput: args.rawInput,
        // AQ39 (founder, 2026-12-05): the sentence a word was met in is never stored,
        // so `context_sentence` is not written and stays null.
        lemmaGuess: args.normalised,
        source: args.source,
        status: matched ? 'matched' : 'queued',
        wordId: args.wordId,
        createdAt: args.now,
        resolvedAt: matched ? args.now : null,
      })
      .returning(captureColumns);
    if (inserted === undefined) throw new Error('word_capture_requests insert returned no row');

    if (args.wordId !== null) {
      await tx
        .insert(userWords)
        .values({
          userId: args.userId,
          wordId: args.wordId,
          captureSource: args.source,
          capturedAt: args.now,
        })
        .onConflictDoUpdate({
          target: [userWords.userId, userWords.wordId],
          set: { captureSource: args.source, capturedAt: args.now },
        });
    }
    return { kind: 'created', row: toRow(inserted) };
  });
}

/** One capture of this learner's, or null. */
export async function findMyWord(
  db: Database,
  userId: string,
  id: string,
): Promise<CaptureRow | null> {
  const [row] = await db
    .select(captureColumns)
    .from(wordCaptureRequests)
    .where(and(eq(wordCaptureRequests.id, id), eq(wordCaptureRequests.userId, userId)))
    .limit(1);
  return row === undefined ? null : toRow(row);
}

/** The learner's captures, newest first, keyset on `(created_at, id)`. */
export async function listMyWords(
  db: Database,
  args: { readonly userId: string; readonly limit: number; readonly after: CaptureCursor | null },
): Promise<CaptureRow[]> {
  const { after } = args;
  const rows = await db
    .select(captureColumns)
    .from(wordCaptureRequests)
    .where(
      and(
        eq(wordCaptureRequests.userId, args.userId),
        after === null
          ? sql`true`
          : or(
              lt(wordCaptureRequests.createdAt, after.createdAt),
              and(
                eq(wordCaptureRequests.createdAt, after.createdAt),
                lt(wordCaptureRequests.id, after.id),
              ),
            ),
      ),
    )
    .orderBy(desc(wordCaptureRequests.createdAt), desc(wordCaptureRequests.id))
    .limit(args.limit);
  return rows.map(toRow);
}

/**
 * Removes one of the learner's captures from My Words, and clears the capture mark on
 * its `user_words` row. The word's SRS card is not touched: what the learner studied
 * stays studied (I4). False when the learner has no such capture.
 */
export async function removeMyWord(db: Database, userId: string, id: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lockLearner(tx, userId);
    const [gone] = await tx
      .delete(wordCaptureRequests)
      .where(and(eq(wordCaptureRequests.id, id), eq(wordCaptureRequests.userId, userId)))
      .returning({ wordId: wordCaptureRequests.wordId });
    if (gone === undefined) return false;
    if (gone.wordId !== null) {
      await tx
        .update(userWords)
        .set({ captureSource: null, capturedAt: null })
        .where(and(eq(userWords.userId, userId), eq(userWords.wordId, gone.wordId)));
    }
    return true;
  });
}

/**
 * The words the learner captured that matched one of ours, oldest capture first —
 * the order My Words introduces them in (P123).
 */
export async function listCapturedWordIds(db: Database, userId: string): Promise<string[]> {
  const rows = await db
    .select({ wordId: wordCaptureRequests.wordId })
    .from(wordCaptureRequests)
    .where(
      and(
        eq(wordCaptureRequests.userId, userId),
        isNotNull(wordCaptureRequests.wordId),
        inArray(wordCaptureRequests.status, ['matched', 'approved']),
      ),
    )
    .orderBy(asc(wordCaptureRequests.createdAt), asc(wordCaptureRequests.id));
  return rows.flatMap((r) => (r.wordId === null ? [] : [r.wordId]));
}

/** Which of `wordIds` the learner already has in My Words. */
export async function findCapturedAmong(
  db: Database,
  userId: string,
  wordIds: readonly string[],
): Promise<Set<string>> {
  if (wordIds.length === 0) return new Set();
  const rows = await db
    .select({ wordId: wordCaptureRequests.wordId })
    .from(wordCaptureRequests)
    .where(
      and(
        eq(wordCaptureRequests.userId, userId),
        inArray(wordCaptureRequests.wordId, [...wordIds]),
      ),
    );
  return new Set(rows.flatMap((r) => (r.wordId === null ? [] : [r.wordId])));
}

/**
 * Live words with a live sense whose lemma is one of `lemmas`, as lemma → word id —
 * `02 §6.6` step 1's lookup, on `words_lemma_key`. The caller keeps the best spelling.
 */
export async function findLiveWordsByLemmas(
  db: Database,
  lemmas: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (lemmas.length === 0) return out;
  const rows = await db
    .select({ wordId: words.id, lemma: words.lemma })
    .from(words)
    .where(
      and(
        inArray(words.lemma, [...new Set(lemmas)]),
        eq(words.status, 'live'),
        sql`EXISTS (
          SELECT 1 FROM word_senses ws
          WHERE ws.word_id = ${words.id} AND ws.status = 'live'
        )`,
      ),
    );
  for (const r of rows) out.set(r.lemma, r.wordId);
  return out;
}

/** Every stored text of one learner's captures — what an integration test checks. */
export interface StoredCaptureText {
  readonly id: string;
  readonly rawInput: string;
  readonly contextSentence: string | null;
}

/**
 * A learner's capture rows as stored, text included. Used by integration tests to
 * prove AQ39 (nothing but the captured word is kept, and a removed capture's text is
 * gone); ring 4 does not write SQL (the `learnerCards` precedent).
 */
export async function learnerCaptureTexts(
  db: Database,
  userId: string,
): Promise<StoredCaptureText[]> {
  return db
    .select({
      id: wordCaptureRequests.id,
      rawInput: wordCaptureRequests.rawInput,
      contextSentence: wordCaptureRequests.contextSentence,
    })
    .from(wordCaptureRequests)
    .where(eq(wordCaptureRequests.userId, userId));
}
