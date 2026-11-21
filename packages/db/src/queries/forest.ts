/**
 * The Underwater Forest, read side — ring 3. `05 §4.4` `GET /v1/forest` and the word
 * journal, `03 §7`. Reads only; GP is written by the reward paths (`completion.ts`).
 */
import { and, desc, eq, lt, or, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { words } from '../schema/curriculum.js';
import { treeWordJournal, trees, userForests } from '../schema/gamification.js';
import { srsCards } from '../schema/learning.js';
import { translations } from '../schema/translations.js';
import { CONTENT_LOCALE } from '../contentLocale.js';

/** `timestamptz` comes back as Postgres text; the contract is ISO 8601. */
const iso = (v: string): string => new Date(v).toISOString();

export interface ForestTreeRow {
  readonly id: string;
  readonly species: 'hijol' | 'koroch' | 'sundari' | 'bot';
  readonly ordinal: number;
  readonly gp: number;
  readonly stage: number;
  readonly vigour: number;
  readonly startedAt: string;
  readonly completedAt: string | null;
  readonly sealed: boolean;
  readonly wordCount: number;
}

export async function loadForest(
  db: Database,
  userId: string,
): Promise<{ trees: ForestTreeRow[]; totalMaturedWords: number; activeTreeId: string | null }> {
  const rows = await db
    .select({
      id: trees.id,
      species: trees.species,
      ordinal: trees.ordinal,
      gp: trees.gp,
      stage: trees.stage,
      vigour: trees.vigour,
      startedAt: trees.startedAt,
      completedAt: trees.completedAt,
      sealed: trees.sealed,
      wordCount: trees.wordCount,
    })
    .from(trees)
    .where(eq(trees.userId, userId))
    .orderBy(trees.ordinal);
  const [forest] = await db
    .select({ total: userForests.totalMaturedWords })
    .from(userForests)
    .where(eq(userForests.userId, userId));
  const active = rows.find((t) => !t.sealed);
  return {
    trees: rows.map((t) => ({
      ...t,
      startedAt: iso(t.startedAt),
      completedAt: t.completedAt === null ? null : iso(t.completedAt),
    })),
    totalMaturedWords: forest?.total ?? 0,
    activeTreeId: active?.id ?? null,
  };
}

export interface JournalRow {
  readonly wordId: string;
  readonly lemma: string;
  readonly glossBn: string | null;
  readonly maturedAt: string;
  readonly cardState: 'new' | 'learning' | 'review' | 'relearning' | 'suspended' | null;
}

/**
 * One page of a tree's journal, newest first, keyset-paginated on (matured_at,
 * word_id) — never offset (`05 §4.3`). Null when the tree is not this learner's.
 */
export async function listJournal(
  db: Database,
  args: {
    readonly userId: string;
    readonly treeId: string;
    readonly limit: number;
    readonly after: { readonly maturedAt: string; readonly wordId: string } | null;
  },
): Promise<JournalRow[] | null> {
  const [owned] = await db
    .select({ id: trees.id })
    .from(trees)
    .where(and(eq(trees.id, args.treeId), eq(trees.userId, args.userId)))
    .limit(1);
  if (owned === undefined) return null;

  const rows = await db
    .select({
      wordId: treeWordJournal.wordId,
      lemma: words.lemma,
      glossBn: translations.value,
      maturedAt: treeWordJournal.maturedAt,
      cardState: srsCards.state,
    })
    .from(treeWordJournal)
    .innerJoin(words, eq(words.id, treeWordJournal.wordId))
    .leftJoin(srsCards, eq(srsCards.id, treeWordJournal.srsCardId))
    .leftJoin(
      translations,
      and(
        eq(translations.entityType, 'word_sense'),
        eq(translations.entityId, treeWordJournal.senseId),
        eq(translations.locale, CONTENT_LOCALE.bn),
        eq(translations.field, 'gloss'),
      ),
    )
    .where(
      and(
        eq(treeWordJournal.treeId, args.treeId),
        args.after === null
          ? sql`true`
          : or(
              lt(treeWordJournal.maturedAt, args.after.maturedAt),
              and(
                eq(treeWordJournal.maturedAt, args.after.maturedAt),
                lt(treeWordJournal.wordId, args.after.wordId),
              ),
            ),
      ),
    )
    .orderBy(desc(treeWordJournal.maturedAt), desc(treeWordJournal.wordId))
    .limit(args.limit);
  return rows.map((r) => ({ ...r, maturedAt: iso(r.maturedAt) }));
}
