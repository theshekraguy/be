import { Logger } from '@nestjs/common';
import type { Clock } from '@boro/learning-engine';
import { loadForest, type Database } from '@boro/db';
import {
  SyncBatchResponse,
  SyncNoteDeletePayload,
  SyncNoteFolderDeletePayload,
  SyncNoteFolderUpsertPayload,
  SyncNoteUpsertPayload,
  SyncQuestClaimPayload,
  SyncReviewGradePayload,
  SyncSessionCreatePayload,
  SyncSessionAnswerPayload,
  SyncSessionCompletePayload,
  SyncWordCapturePayload,
  type OutboxEntry,
  type ProblemCode,
} from '@boro/schemas';
import type { z } from 'zod';
import { AppError } from '../../common/errors/app-error.js';
import { fingerprintOf } from '../../common/interceptors/idempotency.interceptor.js';
import type { IdempotencyStore } from '../../common/interceptors/idempotency.types.js';
import type { AuthenticatedLearner, AuthService } from '../auth/auth.service.js';
import type { LearnService } from '../learn/learn.service.js';
import { parseOwnResponse } from '../learn/learn.service.js';
import type { MyWordsService } from '../my-words/my-words.service.js';
import type { NotebookService } from '../notebook/notebook.service.js';
import type { QuestsService } from '../quests/quests.service.js';
import type { GradeService } from '../review/grade.service.js';

type EntryResult = SyncBatchResponse['results'][number];

/**
 * Codes that say "the server could not do it right now", not "this entry is wrong".
 * They stop the batch: the entries not yet processed get no result, so the device
 * keeps them and sends them again later (`05 §8.2`, AQ31). Marking them `rejected`
 * would make the device quarantine work that is perfectly valid.
 */
const TRANSIENT: ReadonlySet<ProblemCode> = new Set<ProblemCode>([
  'INTERNAL',
  'SERVICE_UNAVAILABLE',
  'RATE_LIMITED',
]);

/** An entry ready to run: the online route it stands for, and how to run it. */
interface Prepared {
  /** The online endpoint's method and path, so the idempotency scope is the online one. */
  readonly method: 'POST' | 'PUT' | 'DELETE';
  readonly path: string;
  readonly run: (learner: AuthenticatedLearner, key: string) => Promise<unknown>;
}

/** Parses an entry's payload for one operation; null when it does not match. */
type Route = (payload: unknown) => Prepared | null;

function route<P>(
  schema: z.ZodType<P>,
  path: (p: P) => string,
  run: (learner: AuthenticatedLearner, p: P, key: string) => Promise<unknown>,
  method: Prepared['method'] = 'POST',
): Route {
  return (payload) => {
    const parsed = schema.safeParse(payload);
    if (!parsed.success) return null;
    const p = parsed.data;
    return { method, path: path(p), run: (learner, key) => run(learner, p, key) };
  };
}

/**
 * The offline outbox's server side — `POST /v1/sync/batch` (`05 §8.2`–`§8.3`, I2,
 * `05 §16` AQ31). Ring 2, and deliberately thin: each entry is handed to the SAME
 * service its online endpoint uses, under the SAME idempotency scope, so an outbox
 * replay can never award anything an online retry would not — the property
 * `11 §8.2` asks for. Nothing here computes a reward.
 */
export class SyncService {
  private readonly logger = new Logger('sync');
  private readonly routes: Partial<Record<OutboxEntry['operation'], Route>>;

  constructor(
    private readonly db: Database,
    private readonly idempotency: IdempotencyStore,
    learn: LearnService,
    grader: GradeService,
    quests: QuestsService,
    notebook: NotebookService,
    myWords: MyWordsService,
    private readonly auth: AuthService,
    private readonly clock: Clock,
  ) {
    this.routes = {
      // T-032c: no online twin, so its idempotency scope is a sync-only path.
      'session.create': route(
        SyncSessionCreatePayload,
        (p) => `/v1/sync/lesson-sessions/${p.sessionId}`,
        (l, p, key) => learn.createOfflineSession(l.userId, p.sessionId, p.body, key),
      ),
      'session.answer': route(
        SyncSessionAnswerPayload,
        (p) => `/v1/learn/lesson-sessions/${p.sessionId}/answers`,
        // AQ32: an offline answer is never refused for hearts; it spends down to 0.
        (l, p, key) => learn.submitAnswer(l.userId, p.sessionId, p.body, key, l.createdAt, true),
      ),
      'session.complete': route(
        SyncSessionCompletePayload,
        (p) => `/v1/learn/lesson-sessions/${p.sessionId}/complete`,
        (l, p, key) => learn.completeSession(l.userId, p.sessionId, p.body, key),
      ),
      'review.grade': route(
        SyncReviewGradePayload,
        (p) => `/v1/review/cards/${p.cardId}/grade`,
        (l, p, key) => grader.grade(l.userId, p.cardId, p.body, key),
      ),
      'quest.claim': route(
        SyncQuestClaimPayload,
        () => '/v1/quests/chest/claim',
        (l, p, key) => quests.claimChest(l.userId, p.body, key),
      ),
      // T-047a (AQ36): the Notebook, under its online routes' methods.
      'note.upsert': route(
        SyncNoteUpsertPayload,
        (p) => `/v1/notes/${p.noteId}`,
        (l, p) => notebook.upsert(l.userId, p.noteId, p.body),
        'PUT',
      ),
      'note.delete': route(
        SyncNoteDeletePayload,
        (p) => `/v1/notes/${p.noteId}`,
        (l, p) => notebook.remove(l.userId, p.noteId, p.body),
        'DELETE',
      ),
      'note_folder.upsert': route(
        SyncNoteFolderUpsertPayload,
        (p) => `/v1/notes/folders/${p.folderId}`,
        (l, p) => notebook.upsertFolder(l.userId, p.folderId, p.body),
        'PUT',
      ),
      'note_folder.delete': route(
        SyncNoteFolderDeletePayload,
        (p) => `/v1/notes/folders/${p.folderId}`,
        (l, p) => notebook.deleteFolder(l.userId, p.folderId),
        'DELETE',
      ),
      // T-046: My Words capture works offline (`05 §8.1`); removing one does not (P122).
      'word.capture': route(
        SyncWordCapturePayload,
        (p) => `/v1/my-words/${p.captureId}`,
        (l, p) => myWords.capture(l.userId, p.captureId, p.body),
        'PUT',
      ),
    };
  }

  async batch(
    learner: AuthenticatedLearner,
    entries: readonly OutboxEntry[],
  ): Promise<SyncBatchResponse> {
    // `(clientTs, key)` order (`11 §8.2`): the order the learner acted in, with a stable
    // tie-break, so the same outbox always replays the same way.
    const ordered = [...entries].sort(
      (a, b) => Date.parse(a.clientTs) - Date.parse(b.clientTs) || cmp(a.key, b.key),
    );

    const results: EntryResult[] = [];
    for (const entry of ordered) {
      const result = await this.one(learner, entry);
      if (result === null) break; // transient: stop, the rest stays in the outbox
      results.push(result);
    }

    const last = ordered.at(-1);
    const progress = await this.auth.progress(learner, last?.tzOffsetMinutes ?? 0);
    const forest = await loadForest(this.db, learner.userId);
    const active = forest.trees.find((t) => t.id === forest.activeTreeId);
    return parseOwnResponse(SyncBatchResponse, {
      results,
      authoritative: {
        xpTotal: progress.totalXp,
        pearls: progress.pearls,
        streakLength: progress.streak.currentLength,
        activeTreeGp: active?.gp ?? 0,
      },
      serverTime: new Date(this.clock.now()).toISOString(),
    });
  }

  /** One entry's result, or null when the server cannot take it right now. */
  private async one(
    learner: AuthenticatedLearner,
    entry: OutboxEntry,
  ): Promise<EntryResult | null> {
    const prepare = this.routes[entry.operation];
    if (prepare === undefined) return rejected(entry, 'SYNC_OPERATION_UNSUPPORTED');
    const prepared = prepare(entry.payload);
    if (prepared === null) return rejected(entry, 'VALIDATION_FAILED');

    // The interceptor's scope for the online request — `user:METHOD:url:key` — so an
    // entry that already landed online gets its stored response back. The fingerprint
    // is of the RAW body, as the interceptor sees it before Zod fills in defaults.
    const scopedKey = `${learner.userId}:${prepared.method}:${prepared.path}:${entry.key}`;
    const fingerprint = fingerprintOf((entry.payload as { body?: unknown }).body);
    const stored = await this.idempotency.get(scopedKey);
    if (stored !== null) {
      if (stored.fingerprint !== fingerprint) {
        return rejected(entry, 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY');
      }
      return { key: entry.key, status: 'replayed', result: stored.response };
    }

    try {
      const response = await prepared.run(learner, entry.key);
      await this.idempotency.set(scopedKey, { fingerprint, response });
      return { key: entry.key, status: 'applied', result: response };
    } catch (err: unknown) {
      if (err instanceof AppError && !TRANSIENT.has(err.code)) return rejected(entry, err.code);
      // Ours, not the entry's: keep it in the outbox and say so in the log.
      this.logger.error(
        {
          operation: entry.operation,
          code: err instanceof AppError ? err.code : 'UNEXPECTED',
          err,
        },
        'sync entry failed; batch stopped',
      );
      return null;
    }
  }
}

function rejected(entry: OutboxEntry, code: ProblemCode): EntryResult {
  return { key: entry.key, status: 'rejected', code };
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
