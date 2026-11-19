import { forestScore, treeVisual } from '@boro/learning-engine';
import { ForestResponse, JournalResponse, type CursorQuery } from '@boro/schemas';
import { listJournal, loadForest, type Database } from '@boro/db';
import { AppError, NotFoundError } from '../../common/errors/app-error.js';
import { parseOwnResponse } from '../learn/learn.service.js';

/**
 * The Underwater Forest — ring 2. `05 §4.4`, `03 §7`.
 *
 * Everything shown is derived from stored GP by the engine (`treeVisual`,
 * `forestScore`), so the forest can never disagree with the ledger (I4).
 */
export class ForestService {
  constructor(private readonly db: Database) {}

  async forest(userId: string): Promise<ForestResponse> {
    const f = await loadForest(this.db, userId);
    const active = f.trees.find((t) => t.id === f.activeTreeId);
    return parseOwnResponse(ForestResponse, {
      forestScore: forestScore({
        trees: f.trees.map((t) => ({
          species: t.species,
          stage: t.stage,
          sealed: t.sealed,
          gp: t.gp,
        })),
        activeTree: active === undefined ? undefined : { gp: active.gp },
        totalMaturedWords: f.totalMaturedWords,
      }),
      trees: f.trees.map((t) => ({
        id: t.id,
        species: t.species,
        ordinal: t.ordinal,
        gp: t.gp,
        stage: t.stage,
        within: treeVisual(t.gp).within,
        // `07 §13.3`: visual only. Stored; the wilt job lands with the forest scene (P54).
        vigour: t.vigour,
        startedAt: t.startedAt,
        completedAt: t.completedAt,
        sealed: t.sealed,
        wordCount: t.wordCount,
      })),
      activeTreeId: f.activeTreeId,
      totalMaturedWords: f.totalMaturedWords,
    });
  }

  async journal(userId: string, treeId: string, q: CursorQuery): Promise<JournalResponse> {
    const after = q.cursor === undefined ? null : decodeCursor(q.cursor);
    // One extra row tells us whether there is a next page without a COUNT.
    const rows = await listJournal(this.db, { userId, treeId, limit: q.limit + 1, after });
    if (rows === null) throw new NotFoundError('TREE_NOT_FOUND', { meta: { treeId } });
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return parseOwnResponse(JournalResponse, {
      data: page.map((r) => ({
        wordId: r.wordId,
        lemma: r.lemma,
        // A sense with no reviewed Bangla gloss yet shows the lemma alone (I6).
        glossBn: r.glossBn ?? '',
        maturedAt: r.maturedAt,
        currentState: r.cardState ?? 'review',
        // P54: lapsed since maturing = back in relearning.
        forgotten: r.cardState === 'relearning',
      })),
      nextCursor:
        rows.length > q.limit && last !== undefined
          ? encodeCursor({ maturedAt: last.maturedAt, wordId: last.wordId })
          : null,
    });
  }
}

interface JournalCursor {
  readonly maturedAt: string;
  readonly wordId: string;
}

function encodeCursor(c: JournalCursor): string {
  return Buffer.from(JSON.stringify(c), 'utf8').toString('base64url');
}

/** An unreadable cursor is the client's mistake, not ours: 422, never a 500. */
function decodeCursor(raw: string): JournalCursor {
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Partial<JournalCursor>;
    if (typeof c.maturedAt === 'string' && typeof c.wordId === 'string') {
      return { maturedAt: c.maturedAt, wordId: c.wordId };
    }
  } catch {
    // fall through
  }
  throw new AppError('VALIDATION_FAILED', { detail: 'cursor is not a journal cursor' });
}
