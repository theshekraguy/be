import { describe, expect, it } from 'vitest';
import { fixedClock } from '@boro/learning-engine';
import type { Database } from '@boro/db';
import type { OutboxEntry } from '@boro/schemas';
import { AppError } from '../common/errors/app-error.js';
import { MemoryIdempotencyStore } from '../common/interceptors/memory-idempotency.store.js';
import type { AuthenticatedLearner, AuthService } from '../modules/auth/auth.service.js';
import type { LearnService } from '../modules/learn/learn.service.js';
import type { MyWordsService } from '../modules/my-words/my-words.service.js';
import type { NotebookService } from '../modules/notebook/notebook.service.js';
import type { QuestsService } from '../modules/quests/quests.service.js';
import type { GradeService } from '../modules/review/grade.service.js';
import { SyncService } from '../modules/sync/sync.service.js';

/**
 * The batch's control flow, with the services faked: the order entries run in, and
 * what a failure that is OURS (not the entry's) does to the rest of the batch.
 * The database-backed behaviour is `sync.spec.ts`.
 */
const LEARNER: AuthenticatedLearner = {
  userId: '00000000-0000-4000-8000-000000000001',
  sessionId: '00000000-0000-4000-8000-000000000002',
  createdAt: '2026-12-01T00:00:00.000Z',
};
const CARD = '00000000-0000-4000-8000-0000000000c1';

const grade = (key: string, clientTs: string): OutboxEntry => ({
  key,
  operation: 'review.grade',
  clientTs,
  tzOffsetMinutes: 360,
  deviceInstallId: '00000000-0000-4000-8000-0000000000aa',
  payload: {
    cardId: CARD,
    body: {
      itemId: 'item-1',
      answer: { kind: 'option', optionId: 'a' },
      elapsedMs: 1000,
      attemptNo: 1,
      clientTs,
      tzOffsetMinutes: 360,
    },
  },
});

function service(gradeImpl: (key: string) => Promise<unknown>): {
  sync: SyncService;
  store: MemoryIdempotencyStore;
  calls: string[];
} {
  const calls: string[] = [];
  const grader = {
    grade: async (_u: string, _c: string, _b: unknown, key: string) => {
      calls.push(key);
      return gradeImpl(key);
    },
  } as unknown as GradeService;
  const auth = {
    progress: async () => ({ totalXp: 7, pearls: 3, streak: { currentLength: 2 } }),
  } as unknown as AuthService;
  // `loadForest` is the only database read; a learner with no trees reads as empty.
  const db = {
    select: () => ({
      from: () => ({
        where: () => Object.assign(Promise.resolve([]), { orderBy: async () => [] }),
      }),
    }),
  } as unknown as Database;
  const store = new MemoryIdempotencyStore();
  const sync = new SyncService(
    db,
    store,
    {} as LearnService,
    grader,
    {} as QuestsService,
    {} as NotebookService,
    {} as MyWordsService,
    auth,
    fixedClock(Date.parse('2026-12-03T12:00:00.000Z')),
  );
  return { sync, store, calls };
}

describe('SyncService.batch', () => {
  it('runs entries by instant, not by string, with the key as the tie-break', async () => {
    const { sync, calls } = service(async (key) => ({ key }));
    // As strings ".5Z" sorts before "Z"; as instants it is half a second later.
    await sync.batch(LEARNER, [
      grade('outbox-c', '2026-12-03T10:00:00.5Z'),
      grade('outbox-b', '2026-12-03T10:00:00Z'),
      grade('outbox-a', '2026-12-03T10:00:00.000Z'),
    ]);
    expect(calls).toEqual(['outbox-a', 'outbox-b', 'outbox-c']);
  });

  it('stops at a transient failure and leaves it and the rest unanswered', async () => {
    const { sync, store, calls } = service(async (key) => {
      if (key === 'outbox-b') throw new AppError('SERVICE_UNAVAILABLE');
      return { key };
    });
    const res = await sync.batch(LEARNER, [
      grade('outbox-a', '2026-12-03T10:00:00Z'),
      grade('outbox-b', '2026-12-03T10:01:00Z'),
      grade('outbox-c', '2026-12-03T10:02:00Z'),
    ]);
    expect(res.results).toEqual([
      { key: 'outbox-a', status: 'applied', result: { key: 'outbox-a' } },
    ]);
    expect(calls).toEqual(['outbox-a', 'outbox-b']);
    // Nothing stored for the failure: the retry must run it, not replay it.
    expect(
      await store.get(`${LEARNER.userId}:POST:/v1/review/cards/${CARD}/grade:outbox-b`),
    ).toBeNull();
    expect(res.authoritative).toEqual({ xpTotal: 7, pearls: 3, streakLength: 2, activeTreeGp: 0 });
    expect(res.serverTime).toBe('2026-12-03T12:00:00.000Z');
  });

  it('treats an unexpected throw as ours, not the entry’s', async () => {
    const { sync } = service(async () => {
      throw new TypeError('boom');
    });
    const res = await sync.batch(LEARNER, [grade('outbox-a', '2026-12-03T10:00:00Z')]);
    expect(res.results).toEqual([]);
  });

  it('rejects with the service’s code when the entry itself is wrong, and goes on', async () => {
    const { sync } = service(async (key) => {
      if (key === 'outbox-a') throw new AppError('SRS_CARD_NOT_DUE');
      return { key };
    });
    const res = await sync.batch(LEARNER, [
      grade('outbox-a', '2026-12-03T10:00:00Z'),
      grade('outbox-b', '2026-12-03T10:01:00Z'),
    ]);
    expect(res.results).toEqual([
      { key: 'outbox-a', status: 'rejected', code: 'SRS_CARD_NOT_DUE' },
      { key: 'outbox-b', status: 'applied', result: { key: 'outbox-b' } },
    ]);
  });
});
